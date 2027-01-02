import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import { asTable, queryMock, tableMock } from '../testing/table-mock.testing';

import { AppStoreSwarmChangesRepository } from './app-store-swarm-changes.repository';

const tenantId = 'default';
const operation = { kind: 'install' as const, params: {}, progress: {}, actorUserId: null, asAdmin: false };
const change = { swarmId: 'swarm', installationId: 'app', operation };
const bindings = (fqdn: string) =>
  ({ ports: {}, http: { web: { enabled: true, kind: 'custom', fqdn } }, dependencies: {}, networks: [] }) as never;

describe('AppStoreSwarmChangesRepository', () => {
  const setup = (overrides: Parameters<typeof tableMock>[0] = {}) => {
    const query = queryMock();
    const manager = tableMock({
      createQueryBuilder: jest.fn(() => query),
      create: jest.fn((_type, row) => row),
      save: jest.fn(async (row) => row),
      ...overrides,
    });

    return { query, manager, rows: new AppStoreSwarmChangesRepository(asTable(tableMock(), manager)) };
  };

  it('saves a new installation with its operation', async () => {
    const { manager, rows } = setup();

    await rows.begin({ ...change, create: { name: 'shop' } });

    expect(manager.insert.mock.calls).toEqual([
      [AppStoreInstallationEntity, { name: 'shop', id: 'app', swarmId: 'swarm', tenantId }],
      [AppStoreOperationEntity, expect.objectContaining({ kind: 'install', installationId: 'app', status: 'queued' })],
    ]);
  });

  it('refuses changes when the installation is gone or the entry server is another one', async () => {
    const gone = setup({ update: jest.fn(async () => ({ affected: 0 })) });

    await expect(gone.rows.begin({ ...change, patch: {} })).rejects.toMatchObject({ reason: 'busy' });
    expect(gone.manager.insert).not.toHaveBeenCalled();

    const moved = setup({ findOne: jest.fn(async () => ({ generation: 2 })) });

    await expect(moved.rows.begin({ ...change, patch: {}, entryGeneration: 1 })).rejects.toMatchObject({
      reason: 'entry_changed',
    });
  });

  it.each([
    ['uq_billing_app_store_operations_open', 'busy'],
    ['uq_billing_app_store_installations_swarm_name', 'name_taken'],
    ['uq_billing_app_store_installations_item_name', 'name_taken'],
    ['PK_billing_app_store_web_entries', 'entry_changed'],
  ])('reads the unique index %s as %s', async (constraint, reason) => {
    const { rows } = setup({
      insert: jest.fn(async () => {
        throw Object.assign(new Error('duplicate key'), { driverError: { constraint } });
      }),
    });

    await expect(rows.begin({ ...change, create: {} })).rejects.toMatchObject({ reason });
  });

  it('does not hide other errors of the database', async () => {
    const { rows } = setup({ insert: jest.fn().mockRejectedValue(new Error('connection lost')) });

    await expect(rows.begin({ ...change, create: {} })).rejects.toThrow('connection lost');
  });

  it('moves the web entry only from the servers that were read', async () => {
    const entry = { userId: 'u', mode: 'single', servers: [], asAdmin: false, gatewayKey: 'k', follow: [] } as never;
    const first = setup();

    await first.rows.moveEntry({ swarmId: 'swarm', generation: null, entry, apps: [], cleanups: [] });
    expect(first.manager.insert.mock.calls[0]).toEqual([
      AppStoreWebEntryEntity,
      expect.objectContaining({ generation: 1, state: 'pending' }),
    ]);

    const other = setup({ update: jest.fn(async () => ({ affected: 0 })) });

    await expect(
      other.rows.moveEntry({ swarmId: 'swarm', generation: 4, entry, apps: [], cleanups: [] }),
    ).rejects.toMatchObject({ reason: 'entry_changed' });

    // An application got a web address since the applications were read.
    const late = setup({ find: jest.fn(async () => [{ id: 'new', status: 'running', bindings: bindings('a.de') }]) });

    await expect(
      late.rows.moveEntry({ swarmId: 'swarm', generation: 4, entry, apps: [], cleanups: [] }),
    ).rejects.toMatchObject({ reason: 'entry_changed' });
  });

  it('gives back only names the application does not use', async () => {
    const { manager, rows } = setup();

    await rows.keepNames('app', { itemId: 'item', fqdns: [] });
    await rows.releaseNames('swarm', 'app', 'item');

    for (const [, where] of manager.delete.mock.calls)
      expect(where).toEqual({ installationId: 'app', itemId: 'item', tenantId });
  });

  it('refuses a host name another application of the server has', async () => {
    const neighbour = { id: 'other', bindings: bindings('shop.example.com') };
    const taken = setup({ find: jest.fn().mockResolvedValueOnce([neighbour]).mockResolvedValue([]) });
    const row = { id: 'app', subscriptionItemId: 'item', bindings: bindings('shop.example.com') };

    await expect(taken.rows.saveOnServer(row)).rejects.toMatchObject({
      reason: 'hostname_taken',
      fqdn: 'shop.example.com',
    });

    // A name it has already is never refused.
    const own = setup({
      find: jest.fn(async () => [{ id: 'app', bindings: bindings('shop.example.com') }, neighbour]),
    });

    await expect(own.rows.saveOnServer(row)).resolves.toMatchObject({ id: 'app', tenantId });
  });

  it('forgets an application together with what it leaves', async () => {
    const { manager, rows } = setup();

    await rows.forget('app', [{ swarmId: 'swarm', installationId: 'app', kind: 'gateway' }]);

    expect(manager.insert).toHaveBeenCalledTimes(1);
    expect(manager.delete).toHaveBeenLastCalledWith(AppStoreInstallationEntity, { id: 'app', tenantId });
  });
});
