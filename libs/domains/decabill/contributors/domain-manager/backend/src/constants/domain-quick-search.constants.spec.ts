import { HOST_TABLES } from '@forepath/decabill/backend/util-contributor-host';
import { Column, DataSource, Entity, PrimaryColumn } from 'typeorm';

import { DomainEntity } from '../entities/domain.entity';

import { DOMAIN_QUICK_SEARCH } from './domain-quick-search.constants';

const USER = 'aaaaaaaa-0000-4000-8000-000000000001';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: () => 'tenant-a',
}));

/** Profiles belong to the host. Only the SQL is built, there is no server. */
@Entity(HOST_TABLES.customerProfiles)
class CustomerProfile {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', name: 'tenant_id' })
  tenantId!: string;
}

describe('DOMAIN_QUICK_SEARCH', () => {
  let database: DataSource;
  const sqlOf = (area: string): string => {
    const source = DOMAIN_QUICK_SEARCH.find((entry) => entry.area === area);
    const [sql, parameters] =
      source?.scoped({ dataSource: database, userId: USER } as never).getQueryAndParameters() ?? [];

    return (sql ?? '').replace(/\$(\d+)/g, (_, position: string) => `'${String(parameters?.[Number(position) - 1])}'`);
  };

  beforeAll(async () => {
    database = new DataSource({ type: 'postgres', entities: [DomainEntity, CustomerProfile] });
    await (database as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  it('opens the page of the domains and asks for the scopes of its lists', () => {
    expect(DOMAIN_QUICK_SEARCH.map(({ type, area, page, scopes }) => [type, area, page, scopes])).toEqual([
      ['domain-manager.domain', 'customer', 'registered-domains', ['domains:read']],
      ['domain-manager.domain', 'admin', 'registered-domains', ['domains:admin']],
    ]);
  });

  it('shows customers only their own domains', () => {
    expect(sqlOf('customer')).toMatch(/"billing_domains" "domain"/);
    expect(sqlOf('customer')).toMatch(/tenant_id"? = 'tenant-a'/);
    expect(sqlOf('customer')).toMatch(new RegExp(`user_id"? = '${USER}'`));
  });

  it('limits the administration to the tenant', () => {
    expect(sqlOf('admin')).toMatch(/tenant_id"? = 'tenant-a'/);
    expect(sqlOf('admin')).not.toContain(USER);
  });
});
