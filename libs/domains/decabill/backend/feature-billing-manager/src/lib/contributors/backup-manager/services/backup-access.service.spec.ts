import { ForbiddenException } from '@nestjs/common';

import { BackupAccessService } from './backup-access.service';
import { BackupRestoresService } from './backup-restores.service';
import { BackupTargetsService } from './backup-targets.service';

const contents = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };

function access(
  options: { owner?: string; suspended?: boolean; module?: string; status?: string; offered?: boolean } = {},
) {
  const item = {
    id: 'item',
    subscriptionId: 'sub',
    provisioningStatus: 'active',
    providerReference: 'x',
    suspendedAt: options.suspended ? new Date() : null,
  };

  return new BackupAccessService(
    { findById: async () => ({ id: 'sub', userId: options.owner ?? 'alice', status: 'active' }) } as never,
    { findByIdAndSubscriptionId: async () => item, findByIdWithRelations: async () => item } as never,
    {
      findActiveBySubscriptionId: async () => [
        {
          status: options.status ?? 'active',
          addon: { implementationType: 'module', moduleKey: options.module ?? 'backup-manager' },
        },
      ],
    } as never,
    {
      assertAvailable: async () => {
        if (options.offered === false) throw new ForbiddenException({ code: 'ADDON_NOT_OFFERED' });
      },
    } as never,
  );
}

describe('access to backups', () => {
  it('lets only the owner or an admin in, and only with the active add-on', async () => {
    await expect(access().assertService('sub', 'item', { userId: 'alice' })).resolves.toBeTruthy();
    await expect(access().assertService('sub', 'item', { asAdmin: true })).resolves.toBeTruthy();
    await expect(access().assertService('sub', 'item', { userId: 'bob' })).rejects.toThrow();
    await expect(access().assertService('sub', 'item', {})).rejects.toThrow();
    await expect(access({ module: 'antivirus' }).assertService('sub', 'item', { asAdmin: true })).rejects.toThrow();
  });

  it('compares the owner for admins too when data of a customer goes to a server', async () => {
    await expect(access().assertOwnItem('item', 'alice')).resolves.toBeTruthy();
    await expect(access().assertOwnItem('item', 'bob')).rejects.toThrow();
    await expect(access({ suspended: true }).assertOwnItem('item', 'alice')).rejects.toThrow();
  });

  it('hides resources of other customers', () => {
    expect(() => access().assertOwner({ userId: 'alice' }, { userId: 'bob' }, 'x')).toThrow('x');
    expect(() => access().assertOwner(null, { asAdmin: true }, 'x')).toThrow('x');
    expect(() => access().ownerOf({ userId: 'bob' }, 'alice')).not.toThrow();
    expect(access().ownerOf({ userId: 'bob' }, 'alice')).toBe('bob');
  });
});

describe('targets', () => {
  const row = () => ({
    id: 't',
    userId: 'alice',
    name: 'Box',
    type: 'ftps',
    config: { host: 'a.example', username: 'u' },
    credentials: { password: 'top-secret' },
    isDefault: true,
    status: 'verified',
    createdAt: new Date(),
  });

  function build(offered = true) {
    const stored = row();
    const targets = {
      findById: async () => stored,
      save: async (value: object) => value,
      create: jest.fn(),
      setDefault: jest.fn(),
      delete: jest.fn(),
    };
    const plans = { findByUser: jest.fn(async (): Promise<unknown[]> => []) };
    const service = new BackupTargetsService(
      targets as never,
      plans as never,
      { findIdsByTarget: async () => [] } as never,
      {} as never,
      { countOpen: async () => 0 } as never,
      access({ offered }),
      {} as never,
      { record: jest.fn() } as never,
    );

    return { service, targets, plans };
  }

  it('never returns credentials', async () => {
    const dto = await build().service.get('t', { userId: 'alice' });

    expect(JSON.stringify(dto)).not.toContain('top-secret');
    expect(dto.storedCredentials).toEqual(['password']);
  });

  it('asks for the login data again before stored secrets go to another server', async () => {
    const { service } = build();
    const config = { host: 'evil.example', username: 'u' };

    await expect(service.update('t', { config }, { asAdmin: true })).rejects.toMatchObject({
      response: { code: 'credentials_required' },
    });
    await expect(service.update('t', { config, credentials: { password: 'n' } }, { userId: 'alice' })).resolves.toEqual(
      expect.objectContaining({ status: 'unverified' }),
    );
    await expect(service.update('t', { name: 'x' }, { userId: 'bob' })).rejects.toThrow();
  });

  it('cannot be created or changed by customers when the add-on is not offered, but still be seen', async () => {
    const { service, targets } = build(false);
    const refused = { status: 403, response: { code: 'ADDON_NOT_OFFERED' } };
    const alice = { userId: 'alice' };
    const dto = { name: 'n', type: 'ftps', config: {}, credentials: {} } as never;

    await expect(service.create(dto, alice)).rejects.toMatchObject(refused);
    await expect(service.update('t', { name: 'x' }, alice)).rejects.toMatchObject(refused);
    await expect(service.setDefault('t', alice)).rejects.toMatchObject(refused);
    expect(targets.create).not.toHaveBeenCalled();
    expect(targets.setDefault).not.toHaveBeenCalled();
    await expect(service.get('t', alice)).resolves.toMatchObject({ id: 't' });
    await expect(service.update('t', { name: 'x' }, { asAdmin: true })).resolves.toMatchObject({ name: 'x' });
  });

  it('is not removed while a plan names it', async () => {
    const { service, plans, targets } = build();

    plans.findByUser.mockResolvedValue([{ targetId: 't' }]);
    await expect(service.remove('t', { userId: 'alice' })).rejects.toMatchObject({
      response: { code: 'target_in_use' },
    });
    expect(targets.delete).not.toHaveBeenCalled();
  });
});

describe('restores', () => {
  function build(owner: string) {
    const run = {
      id: 'run',
      userId: 'alice',
      setId: 'set',
      status: 'succeeded',
      deleting: false,
      contents,
      snapshots: [{ id: 'f', kind: 'files' }],
      manifest: null,
      serviceName: 'srv',
    };
    const restores = { countOpen: async () => 0, create: jest.fn(async (data: object) => ({ id: 'x', ...data })) };
    const runRows = { create: jest.fn(async () => ({ id: 'safety' })), findById: async () => run };
    const runner = { createSet: jest.fn(async () => ({ id: 'safety-set' })), kick: jest.fn() };
    const service = new BackupRestoresService(
      restores as never,
      runRows as never,
      { findById: async () => ({ id: 'set', targetId: 't' }) } as never,
      { findById: async () => ({ id: 't', userId: 'alice' }) } as never,
      { require: async () => run } as never,
      access({ owner }),
      runner as never,
      { record: jest.fn() } as never,
    );

    return { service, restores, runRows };
  }

  it('backs up the destination first', async () => {
    const { service, restores, runRows } = build('alice');

    await service.create('run', { subscriptionItemId: 'item', scope: 'server', entries: [] }, { userId: 'alice' });

    expect(runRows.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'safety', planId: null }));
    expect(restores.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'waiting', safetyRunId: 'safety' }));
  });

  it('refuses a destination of another customer, for admins too', async () => {
    const { service, restores } = build('bob');

    await expect(
      service.create('run', { subscriptionItemId: 'item', scope: 'server', entries: [] }, { asAdmin: true }),
    ).rejects.toThrow();
    expect(restores.create).not.toHaveBeenCalled();
  });
});
