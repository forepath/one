import type { DataSource } from 'typeorm';

import { createDnsTestDatabase } from '../testing/dns-manager-database.testing';

import { DNS_QUICK_SEARCH } from './dns-manager-quick-search.constants';

const USER = 'aaaaaaaa-0000-4000-8000-000000000001';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: () => 'tenant-a',
}));

describe('DNS_QUICK_SEARCH', () => {
  let database: DataSource;
  const sqlOf = (type: string, area: string): string => {
    const source = DNS_QUICK_SEARCH.find((entry) => entry.type === type && entry.area === area);
    const [sql, parameters] =
      source?.scoped({ dataSource: database, userId: USER } as never).getQueryAndParameters() ?? [];

    return (sql ?? '').replace(/\$(\d+)/g, (_, position: string) => `'${String(parameters?.[Number(position) - 1])}'`);
  };

  beforeAll(async () => {
    database = await createDnsTestDatabase();
  });

  it('opens the pages of the add-on and asks for the scopes of the DNS lists', () => {
    expect(DNS_QUICK_SEARCH.map(({ type, area, page, scopes }) => [type, area, page, scopes])).toEqual([
      ['dns-manager.zone', 'customer', 'domains', ['dns:read']],
      ['dns-manager.zone', 'admin', 'domains', ['dns:admin']],
      ['dns-manager.subdomain', 'customer', 'domains', ['dns:read']],
    ]);
  });

  it('finds own domains and those assigned to a service of the customer, never shared zones', () => {
    const sql = sqlOf('dns-manager.zone', 'customer');

    expect(sql).toMatch(/"billing_dns_zones" "zone"/);
    expect(sql).toMatch(/tenant_id"? = 'tenant-a'/);
    expect(sql).toMatch(/kind"? = 'customer'/);
    expect(sql).toMatch(new RegExp(`owner_user_id"? = '${USER}'`));
    expect(sql).toContain("g.scope = 'zone' AND g.tenant_id");
  });

  it('finds subdomains through the service that has them', () => {
    const sql = sqlOf('dns-manager.subdomain', 'customer');

    expect(sql).toMatch(/INNER JOIN "billing_dns_zones" "zone"/);
    expect(sql).toMatch(/INNER JOIN "billing_subscriptions" "sub"/);
    expect(sql).toMatch(/tenant_id"? = 'tenant-a'/);
    expect(sql).toMatch(new RegExp(`user_id"? = '${USER}'`));
    expect(sql).toMatch(/scope"? = 'subdomain'/);
  });

  it('limits the administration to the tenant', () => {
    const sql = sqlOf('dns-manager.zone', 'admin');

    expect(sql).toMatch(/tenant_id"? = 'tenant-a'/);
    expect(sql).toMatch(/LEFT JOIN "billing_customer_profiles" "customer"/);
  });
});
