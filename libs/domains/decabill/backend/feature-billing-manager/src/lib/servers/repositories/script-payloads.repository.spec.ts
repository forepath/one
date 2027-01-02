import { runWithTenantId } from '@forepath/shared/backend';
import { IsNull } from 'typeorm';

import { ScriptPayloadsRepository } from './script-payloads.repository';

describe('ScriptPayloadsRepository', () => {
  const now = new Date('2027-01-02T10:00:00Z');
  const execute = jest.fn();
  const conditions: string[] = [];
  const parameters: Record<string, unknown> = {};
  let values: Record<string, unknown> = {};
  const condition = (sql: string, params: Record<string, unknown> = {}) => {
    conditions.push(sql);
    Object.assign(parameters, params);

    return builder;
  };
  const builder: Record<string, jest.Mock> = {
    update: jest.fn(() => builder),
    set: jest.fn((set: Record<string, unknown>) => {
      values = set;

      return builder;
    }),
    where: jest.fn(condition),
    andWhere: jest.fn(condition),
    setParameter: jest.fn((name: string, value: unknown) => {
      parameters[name] = value;

      return builder;
    }),
    execute,
  };
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    findOne: jest.fn().mockResolvedValue(null),
    createQueryBuilder: jest.fn(() => builder),
  };
  const repository = new ScriptPayloadsRepository(table as never);
  const inTenant = <T>(run: () => Promise<T>) => runWithTenantId('acme', run);

  beforeEach(() => {
    jest.clearAllMocks();
    conditions.length = 0;
    values = {};
    execute.mockResolvedValue({ affected: 1 });
    Object.keys(parameters).forEach((name) => delete parameters[name]);
  });

  it('stores a payload for the tenant of the request', async () => {
    const data = { subscriptionItemId: 'item-1', tokenHash: 'h', content: '#!', contentSha256: 's', expiresAt: now };

    await inTenant(() => repository.create(data));

    expect(table.save).toHaveBeenCalledWith({ ...data, tenantId: 'acme' });
  });

  it('only delivers payloads of the tenant that are not wiped', async () => {
    await inTenant(() => repository.findDeliverable('p-1'));

    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 'p-1', tenantId: 'acme', wipedAt: IsNull() } });
  });

  it('reads the delivery status without content and token', async () => {
    await inTenant(() => repository.findLatestForItem('item-1'));

    const [query] = table.findOne.mock.calls[0];

    expect(query.where).toEqual({ subscriptionItemId: 'item-1', tenantId: 'acme' });
    expect(query.order).toEqual({ createdAt: 'DESC' });
    expect(Object.keys(query.select)).not.toEqual(expect.arrayContaining(['content']));
    expect(Object.keys(query.select)).not.toEqual(expect.arrayContaining(['tokenHash']));
  });

  it('counts a delivery only while the payload may be delivered', async () => {
    await expect(inTenant(() => repository.registerFetch('p-1', 5, now))).resolves.toBe(true);

    expect(conditions).toEqual([
      'id = :id',
      'tenant_id = :tenantId',
      'wiped_at IS NULL',
      'expires_at > :now',
      'fetch_count < :maxFetches',
    ]);
    expect(parameters).toEqual({ id: 'p-1', tenantId: 'acme', now, maxFetches: 5 });

    execute.mockResolvedValue({ affected: 0 });

    await expect(inTenant(() => repository.registerFetch('p-1', 5, now))).resolves.toBe(false);
  });

  it('wipes content and token together', async () => {
    await expect(inTenant(() => repository.wipe('p-1', now, true))).resolves.toBe(true);

    expect(values).toEqual({ content: null, tokenHash: null, wipedAt: now, acknowledgedAt: now });
    expect(conditions).toEqual(['id = :id', 'tenant_id = :tenantId', 'wiped_at IS NULL']);

    await inTenant(() => repository.wipe('p-1', now, false));

    expect(values).toEqual({ content: null, tokenHash: null, wipedAt: now });
  });

  it('wipes all payloads of a service', async () => {
    await inTenant(() => repository.wipeForItem('item-1', now));

    expect(values).toEqual({ content: null, tokenHash: null, wipedAt: now });
    expect(conditions).toEqual([
      'subscription_item_id = :subscriptionItemId',
      'tenant_id = :tenantId',
      'wiped_at IS NULL',
    ]);
    expect(parameters).toEqual({ subscriptionItemId: 'item-1', tenantId: 'acme' });
  });

  it('wipes expired payloads of all tenants and counts them', async () => {
    execute.mockResolvedValue({ affected: 3 });

    await expect(repository.wipeExpired(now)).resolves.toBe(3);
    expect(conditions).toEqual(['wiped_at IS NULL', 'expires_at <= :now']);

    execute.mockResolvedValue({});

    await expect(repository.wipeExpired(now)).resolves.toBe(0);
  });
});
