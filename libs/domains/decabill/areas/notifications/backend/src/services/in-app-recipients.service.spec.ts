import type { DataSource } from 'typeorm';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';
import { NoticeRecipientsRepository } from '../repositories/notice-recipients.repository';

import { InAppRecipientsService } from './in-app-recipients.service';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

interface RecordedQuery {
  where: { sql: string; params?: Record<string, unknown> }[];
  joins: { table: string; alias: string; on: string; kind: 'inner' }[];
  limit?: number;
}

/** Query builder double: records the clauses and answers with the next queued rows. */
function createUsersRepository(results: { id: string }[][]) {
  const queries: RecordedQuery[] = [];
  const createQueryBuilder = jest.fn(() => {
    const query: RecordedQuery = { where: [], joins: [] };

    queries.push(query);

    const builder: Record<string, jest.Mock> = {
      select: jest.fn(() => builder),
      from: jest.fn(() => builder),
      where: jest.fn((sql: string, params?: Record<string, unknown>) => {
        query.where.push({ sql, params });

        return builder;
      }),
      andWhere: jest.fn((sql: string, params?: Record<string, unknown>) => {
        query.where.push({ sql, params });

        return builder;
      }),
      innerJoin: jest.fn((table: string, alias: string, on: string) => {
        query.joins.push({ table, alias, on, kind: 'inner' });

        return builder;
      }),
      orderBy: jest.fn(() => builder),
      limit: jest.fn((limit: number) => {
        query.limit = limit;

        return builder;
      }),
      getRawMany: jest.fn(async () => results.shift() ?? []),
    };

    return builder;
  });

  return { repository: { createQueryBuilder } as unknown as DataSource, queries, createQueryBuilder };
}

function whereSql(query: RecordedQuery): string {
  return query.where.map((entry) => entry.sql).join(' AND ');
}

describe('InAppRecipientsService', () => {
  it('maps user rooms to existing accounts of the tenant', async () => {
    const { repository, queries } = createUsersRepository([[{ id: U1 }]]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(resolver.resolveUserIds('tenant-a', [`user:${U1}`, `user:${U2}`, `user:${U1}`])).resolves.toEqual([
      U1,
    ]);
    expect(queries).toHaveLength(1);
    expect(queries[0].where).toEqual([
      { sql: 'u.tenant_id = :tenantId', params: { tenantId: 'tenant-a' } },
      { sql: 'u.id IN (:...ids)', params: { ids: [U1, U2] } },
    ]);
  });

  it('maps profile rooms to the profile owners of the tenant', async () => {
    const { repository, queries } = createUsersRepository([[{ id: U2 }]]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(resolver.resolveUserIds('tenant-a', [`profile:${P1}`])).resolves.toEqual([U2]);
    expect(queries[0].joins).toEqual([
      { table: 'billing_customer_profiles', alias: 'profile', on: 'profile.user_id = u.id', kind: 'inner' },
    ]);
    expect(queries[0].where).toEqual([
      { sql: 'u.tenant_id = :tenantId', params: { tenantId: 'tenant-a' } },
      { sql: 'profile.id IN (:...profileIds)', params: { profileIds: [P1] } },
    ]);
  });

  it('maps staff:admins to unlocked admins and managers of the tenant', async () => {
    const { repository, queries } = createUsersRepository([[{ id: U1 }, { id: U3 }]]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(resolver.resolveUserIds('tenant-a', ['staff:admins'])).resolves.toEqual([U1, U3]);
    expect(queries[0].where).toEqual([
      { sql: 'u.tenant_id = :tenantId', params: { tenantId: 'tenant-a' } },
      { sql: 'u.role IN (:...roles)', params: { roles: ['admin', 'manager'] } },
      { sql: 'u.locked_at IS NULL', params: undefined },
    ]);
    expect(queries[0].joins).toEqual([]);
    expect(queries[0].limit).toBe(MAX_NOTICE_RECIPIENTS);
  });

  it('maps staff:customer-events to staff with the preference on (no row = default off)', async () => {
    const { repository, queries } = createUsersRepository([[{ id: U3 }]]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(resolver.resolveUserIds('tenant-a', ['staff:customer-events'])).resolves.toEqual([U3]);
    expect(queries[0].joins).toEqual([
      {
        table: 'billing_user_notification_preferences',
        alias: 'pref',
        on: 'pref.tenant_id = u.tenant_id AND pref.user_id = u.id',
        kind: 'inner',
      },
    ]);
    expect(whereSql(queries[0])).toContain('u.locked_at IS NULL');
    expect(whereSql(queries[0])).toContain('pref.customer_events = true');
  });

  it('resolves both staff rooms with the admins query only', async () => {
    const { repository, queries } = createUsersRepository([[{ id: U1 }]]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(resolver.resolveUserIds('tenant-a', ['staff:customer-events', 'staff:admins'])).resolves.toEqual([U1]);
    expect(queries).toHaveLength(1);
    expect(queries[0].joins).toEqual([]);
  });

  it('runs one query per room kind and dedupes the recipients', async () => {
    const { repository, queries } = createUsersRepository([
      [{ id: U1 }],
      [{ id: U1 }, { id: U2 }],
      [{ id: U2 }, { id: U3 }],
    ]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(
      resolver.resolveUserIds('tenant-a', [`user:${U1}`, `profile:${P1}`, 'staff:customer-events']),
    ).resolves.toEqual([U1, U2, U3]);
    expect(queries).toHaveLength(3);
  });

  it('ignores unknown rooms, malformed ids and an empty scope without querying', async () => {
    const { repository, createQueryBuilder } = createUsersRepository([]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));

    await expect(
      resolver.resolveUserIds('tenant-a', ['user:not-a-uuid', "profile:1' OR 1=1", 'client:x', 'staff:other']),
    ).resolves.toEqual([]);
    await expect(resolver.resolveUserIds('', ['staff:admins'])).resolves.toEqual([]);
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });

  it('caps the recipients', async () => {
    const many = Array.from({ length: MAX_NOTICE_RECIPIENTS + 10 }, (_, index) => ({ id: `id-${index}` }));
    const { repository } = createUsersRepository([many.slice(0, 20), many]);
    const resolver = new InAppRecipientsService(new NoticeRecipientsRepository(repository));
    const result = await resolver.resolveUserIds('tenant-a', [`user:${U1}`, 'staff:admins']);

    expect(result).toHaveLength(MAX_NOTICE_RECIPIENTS);
  });
});
