import { type DataSource, SelectQueryBuilder } from 'typeorm';

import { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { createDnsTestDatabase } from '../testing/dns-manager-database.testing';

import { DnsOwnedRecordsRepository } from './dns-owned-records.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DnsOwnedRecordsRepository', () => {
  let database: DataSource;

  beforeAll(async () => {
    database = await createDnsTestDatabase();
  });

  afterEach(() => jest.restoreAllMocks());

  it('finds the records of a zone through every grant, only of the tenant', async () => {
    const asked: [string, unknown[]][] = [];

    jest.spyOn(SelectQueryBuilder.prototype, 'getMany').mockImplementation(async function (
      this: SelectQueryBuilder<object>,
    ) {
      asked.push(this.getQueryAndParameters() as [string, unknown[]]);

      return [];
    });
    const repository = new DnsOwnedRecordsRepository(database.getRepository(DnsOwnedRecordEntity));

    await repository.listByZone('zone-1');

    const [[sql, parameters]] = asked;

    expect(sql).toContain('INNER JOIN "billing_dns_zone_grants" "zoneGrant"');
    expect(sql).toMatch(/"zoneGrant"\."?zone_id"? = \$1 AND "?owned"?\."?tenant_id"? = \$2/);
    expect(parameters).toEqual(['zone-1', 'tenant-a']);
  });

  it('writes and deletes only records of the tenant', async () => {
    const table = { create: (row: object) => row, save: jest.fn(async (row: object) => row), delete: jest.fn() };
    const repository = new DnsOwnedRecordsRepository(table as never);

    await expect(repository.create({ recordId: 'r1' } as never)).resolves.toMatchObject({ tenantId: 'tenant-a' });
    await repository.delete('owned-1');
    await repository.deleteOwnedByItem('item-1', 'application-store');

    expect(table.delete.mock.calls).toEqual([
      [{ id: 'owned-1', tenantId: 'tenant-a' }],
      [{ itemId: 'item-1', ownerModule: 'application-store', tenantId: 'tenant-a' }],
    ]);
  });
});
