import type { HostQuickSearchSource, QuickSearchArea } from '@forepath/decabill/backend/util-contributor-host';
import type { DataSource } from 'typeorm';

import { QuickSearchRecordsService } from './quick-search-records.service';
import { createSqlDataSource, readQuickSearchSql } from './testing/search-sql.testing';

const OWN = "user_id\"? = 'aaaaaaaa-0000-4000-8000-000000000001'";

describe('QuickSearchRecordsService', () => {
  const registry = { list: jest.fn() };
  const navigation = { resolveForUser: jest.fn() };
  const registrations = { contributions: jest.fn(() => [] as { value: unknown }[]) };
  const service = new QuickSearchRecordsService(registry as never, navigation as never, registrations as never);
  const sources: readonly HostQuickSearchSource[] = service.listSources();
  const inArea = (area: QuickSearchArea) => sources.filter((source) => source.area === area);
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  afterEach(() => {
    delete process.env.BILLING_DATEV_EXPORT_ENABLED;
  });

  it('has every kind of an area once', () => {
    const kinds = service.listSources().map(({ area, type }) => `${area} ${type}`);

    expect(kinds).toHaveLength(40);
    expect(new Set(kinds).size).toBe(40);
  });

  it('limits everything to the tenant, and records of customers to their own', () => {
    for (const [kind, { sql }] of Object.entries(readQuickSearchSql(dataSource, sources))) {
      expect(sql).toMatch(/tenant_id"? = 'tenant-a'/);

      if (kind.startsWith('customer ')) expect(sql).toMatch(new RegExp(OWN));
    }
  });

  it('hides drafts from customers', () => {
    const found = readQuickSearchSql(dataSource, service.listSources());

    expect(found['customer invoices'].sql).toContain("IN ('issued'");
    expect(found['customer invoices'].sql).not.toContain("'draft'");
    expect(found['customer offers'].sql).not.toContain("'draft'");
    expect(found['customer documents'].sql).toContain("<> 'draft'");
    expect(found['customer documents'].sql).toContain('shared_with_customer');
  });

  it('reads no email address and no internal text for customers', () => {
    for (const { sql, looksIn } of Object.values(readQuickSearchSql(dataSource, inArea('customer')))) {
      expect(`${sql} ${looksIn}`).not.toMatch(
        /email|description|content|failure_reason|config_snapshot|credentials|auth_code|user_values/i,
      );
    }
  });

  it('asks the index never for records of customers, which it cannot tell apart', () => {
    expect(service.listSources().filter(({ area, index }) => area === 'customer' && index)).toEqual([]);
  });

  it('needs the scopes of the lists', () => {
    const scopesOf = (type: string) => inArea('admin').find((source) => source.type === type);

    expect(sources.filter(({ scopes }) => scopes.length === 0)).toEqual([]);
    expect(scopesOf('backorders')?.scopes).toHaveLength(2);
    expect(scopesOf('invoices')?.related?.scope).toBe('customer_profile:admin');
  });

  it('leaves out DATEV exports while they are switched off', () => {
    const datev = service.listSources().find(({ type }) => type === 'datev-exports');

    expect(datev?.isEnabled?.()).toBe(true);
    process.env.BILLING_DATEV_EXPORT_ENABLED = 'false';
    expect(datev?.isEnabled?.()).toBe(false);
  });

  it('passes the kinds and pages of add-ons on', async () => {
    const ofAddon = [sources[0]];

    registry.list.mockReturnValue([{ key: 'acme', quickSearch: ofAddon }, { key: 'without' }]);
    navigation.resolveForUser.mockResolvedValue({ customer: [], admin: [] });

    expect(service.listAddonSources()).toEqual([
      { key: 'acme', sources: ofAddon },
      { key: 'without', sources: [] },
    ]);
    await expect(service.listAddonPages({ userId: 'u-1', isAdmin: false })).resolves.toEqual({
      customer: [],
      admin: [],
    });
    expect(navigation.resolveForUser).toHaveBeenCalledWith({ userId: 'u-1', isAdmin: false });
  });

  it('adds the records of areas that are libraries', () => {
    const ofArea = { type: 'of-area' };

    registrations.contributions.mockReturnValueOnce([{ value: [ofArea] }]);
    expect(service.listSources()).toEqual([...sources, ofArea]);
  });
});
