import { type DataSource, InsertQueryBuilder } from 'typeorm';

import { DnsRecordCleanupEntity } from '../entities/dns-record-cleanup.entity';
import { createDnsTestDatabase } from '../testing/dns-manager-database.testing';

import { DnsRecordCleanupsRepository } from './dns-record-cleanups.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

const HOUR = 60 * 60_000;

describe('DnsRecordCleanupsRepository', () => {
  const table = { update: jest.fn(), delete: jest.fn(), find: jest.fn() };
  const repository = new DnsRecordCleanupsRepository(table as never);
  const now = new Date('2026-12-28T12:00:00Z');

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it('notes a record once', async () => {
    const database: DataSource = await createDnsTestDatabase();
    const asked: string[] = [];

    jest.spyOn(InsertQueryBuilder.prototype, 'execute').mockImplementation(async function (
      this: InsertQueryBuilder<object>,
    ) {
      asked.push(this.getQuery());

      return {} as never;
    });
    await new DnsRecordCleanupsRepository(database.getRepository(DnsRecordCleanupEntity)).add('zone-1', {
      recordId: 'r1',
      recordType: 'A',
      name: 'www.example.org',
    });

    expect(asked[0]).toContain('ON CONFLICT DO NOTHING');
  });

  it('tries again an hour later', async () => {
    await repository.postpone({ id: 'c1', attempts: 1 } as never, now);

    expect(table.update).toHaveBeenCalledWith(
      { id: 'c1', tenantId: 'tenant-a' },
      { attempts: 2, nextAttemptAt: new Date(now.getTime() + HOUR) },
    );
  });

  it('only reads and deletes entries of the tenant', async () => {
    await repository.listDue(now, 50);
    await repository.deleteByRecord('zone-1', 'r1');
    await repository.delete('c1');

    expect(table.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: 'tenant-a' }), take: 50 }),
    );
    expect(table.delete.mock.calls).toEqual([
      [{ zoneId: 'zone-1', recordId: 'r1', tenantId: 'tenant-a' }],
      [{ id: 'c1', tenantId: 'tenant-a' }],
    ]);
  });
});
