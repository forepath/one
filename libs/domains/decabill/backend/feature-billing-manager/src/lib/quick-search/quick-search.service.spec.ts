import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { QuickSearchArea, QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { REQUIRE_SCOPES_KEY, UserEntity, UserRole } from '@forepath/identity/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import { DataSource, SelectQueryBuilder, type EntityTarget, type ObjectLiteral } from 'typeorm';

import { ALERT_QUICK_SEARCH } from '../contributors/alert-manager/alert-manager.quick-search';
import { APP_STORE_QUICK_SEARCH } from '../contributors/application-store/application-store.quick-search';
import { BACKUP_QUICK_SEARCH } from '../contributors/backup-manager/backup-manager.quick-search';
import { CONTAINER_QUICK_SEARCH } from '../contributors/container-manager/container-manager.quick-search';
import { DNS_QUICK_SEARCH } from '../contributors/dns-manager/dns-manager.quick-search';
import { DOMAIN_QUICK_SEARCH } from '../contributors/domain-manager/domain-manager.quick-search';
import { INTERCONNECT_QUICK_SEARCH } from '../contributors/interconnect/interconnect.quick-search';
import { NETWORK_QUICK_SEARCH } from '../contributors/network-manager/network-manager.quick-search';
import { DocumentEntity } from '../documents/entities/document.entity';
import { DocumentsRepository } from '../documents/repositories/documents.repository';

import type { CoreQuickSearchSource } from './core-quick-search.types';
import { QuickSearchController } from './quick-search.controller';
import { QUICK_SEARCH_MAX_HITS, QuickSearchService } from './quick-search.service';
import { QUICK_SEARCH_SOURCES } from './quick-search.sources';
import type { QuickSearchType, QuickSearchUser } from './quick-search.types';

const libDir = join(__dirname, '..');

function entityClasses(dir: string): EntityTarget<ObjectLiteral>[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return entityClasses(path);

    return entry.name.endsWith('.entity.ts')
      ? Object.values(require(path) as Record<string, unknown>).filter(
          (value): value is new () => ObjectLiteral => typeof value === 'function' && /Entity$/.test(value.name),
        )
      : [];
  });
}

const MODULES: Record<string, readonly QuickSearchSource[]> = {
  'alert-manager': ALERT_QUICK_SEARCH,
  'application-store': APP_STORE_QUICK_SEARCH,
  'backup-manager': BACKUP_QUICK_SEARCH,
  'container-manager': CONTAINER_QUICK_SEARCH,
  'dns-manager': DNS_QUICK_SEARCH,
  'domain-manager': DOMAIN_QUICK_SEARCH,
  interconnect: INTERCONNECT_QUICK_SEARCH,
  'network-manager': NETWORK_QUICK_SEARCH,
};
const MODULE_SOURCES = Object.values(MODULES).flat();
const ALL_SOURCES: readonly CoreQuickSearchSource[] = [...QUICK_SEARCH_SOURCES, ...MODULE_SOURCES];
const typesOf = (area: QuickSearchArea) => ALL_SOURCES.filter((s) => s.area === area).map((s) => s.type);

interface Asked {
  type: QuickSearchType;
  area: QuickSearchArea;
  sql: string;
  /** SQL with the parameters in place. */
  text: string;
}

const OWN = 'aaaaaaaa-0000-4000-8000-000000000001';
const customer: QuickSearchUser = { userId: OWN, userRole: UserRole.USER, isApiKeyAuth: false, amr: ['pwd'] };
const manager: QuickSearchUser = { ...customer, userRole: UserRole.MANAGER };
const admin: QuickSearchUser = { ...customer, userRole: UserRole.ADMIN };

describe('QuickSearchService', () => {
  let dataSource: DataSource;
  let service: QuickSearchService;
  let asked: Asked[];
  let rowsOf: (asked: Asked) => Record<string, unknown>[];
  const index = { searchIds: jest.fn() };
  const datev = { isEnabled: jest.fn() };
  const modules = { list: jest.fn() };
  const navigation = { resolveForUser: jest.fn() };
  const allPages = (area: QuickSearchArea) =>
    MODULE_SOURCES.filter((source) => source.area === area).map(({ page }) => ({ id: page }));

  beforeAll(async () => {
    // Real SQL without a server: only the metadata is built.
    dataSource = new DataSource({ type: 'postgres', entities: [UserEntity, ...entityClasses(libDir)] as never });
    await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  beforeEach(() => {
    asked = [];
    rowsOf = () => [];
    index.searchIds.mockReset().mockResolvedValue(null);
    datev.isEnabled.mockReturnValue(true);
    const documents = new DocumentsRepository(dataSource.getRepository(DocumentEntity));

    modules.list.mockReturnValue(Object.entries(MODULES).map(([key, quickSearch]) => ({ key, quickSearch })));
    navigation.resolveForUser
      .mockReset()
      .mockResolvedValue({ customer: allPages('customer'), admin: allPages('admin') });
    service = new QuickSearchService(
      dataSource,
      documents,
      index as never,
      datev as never,
      modules as never,
      navigation as never,
    );
    const sourceOf = new Map<unknown, CoreQuickSearchSource>();

    for (const source of ALL_SOURCES) {
      const { scoped } = source;

      jest.spyOn(source, 'scoped').mockImplementation((context) => {
        const query = scoped(context);

        sourceOf.set(query, source);

        return query;
      });
    }

    jest.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(async function (
      this: SelectQueryBuilder<ObjectLiteral>,
    ) {
      const [sql, parameters] = this.getQueryAndParameters();
      const source = sourceOf.get(this);

      if (!source) throw new Error(`Unknown query: ${sql}`);

      const query = {
        type: source.type,
        area: source.area,
        sql,
        text: sql.replace(/\$(\d+)/g, (_, position: string) => `'${String(parameters[Number(position) - 1])}'`),
      };

      asked.push(query);

      return rowsOf(query) as never;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  const search = async (user: QuickSearchUser, query = 'acme', area?: QuickSearchArea) =>
    await runWithTenantId('tenant-a', async () => await service.search(user, query, area));
  const areas = (area: QuickSearchArea) => asked.filter((query) => query.area === area).map((query) => query.type);
  const text = (type: QuickSearchType, area: QuickSearchArea) =>
    asked.find((query) => query.type === type && query.area === area)?.text ?? '';

  describe('access', () => {
    it('asks for customers only their own records, always with owner and tenant', async () => {
      await search(customer);

      expect(areas('admin')).toEqual([]);
      expect(areas('customer').sort()).toEqual(typesOf('customer').sort());

      for (const query of asked) {
        expect(query.text).toMatch(/tenant_id"? = 'tenant-a'/);
        expect(query.text).toMatch(new RegExp(`user_id"? = '${OWN}'`));
      }
    });

    it('limits every administration query to the tenant of the request', async () => {
      await search(admin);

      expect(areas('admin').sort()).toEqual(typesOf('admin').sort());

      for (const query of asked) expect(query.text).toMatch(/tenant_id"? = 'tenant-a'/);
    });

    it('gives an employee only their own records in the customer area', async () => {
      await search(admin);

      for (const query of asked.filter(({ area }) => area === 'customer')) {
        expect(query.text).toMatch(new RegExp(`user_id"? = '${OWN}'`));
      }
    });

    it('never asks for employees on behalf of a manager', async () => {
      await search(manager);

      expect(areas('admin')).not.toContain('employee-profiles');
      expect(areas('admin')).toContain('customer-profiles');
      expect(index.searchIds.mock.calls.map(([entityType]) => entityType)).not.toContain('employee-profiles');
    });

    it('covers only what the scopes of an access token cover', async () => {
      await search({ ...admin, amr: ['pat'], scopes: ['invoices:read', 'offers:admin'] });

      expect(areas('customer').sort()).toEqual(['invoices', 'offers']);
      expect(areas('admin')).toEqual(['offers']);
    });

    it('finds backorders of the tenant only with both scopes of their list', async () => {
      await search({ ...admin, amr: ['pat'], scopes: ['subscriptions:admin'] }, 'acme', 'admin');
      expect(areas('admin').sort()).toEqual(['container-manager.swarm', 'services', 'subscriptions']);
    });

    it('finds nothing for a token that may only use the search', async () => {
      await expect(search({ ...admin, amr: ['pat'], scopes: ['search:read', 'mcp:write'] })).resolves.toEqual([]);
      expect(asked).toEqual([]);
      expect(index.searchIds).not.toHaveBeenCalled();
    });

    it('gives a token of a customer or manager no more than the role, whatever its scopes say', async () => {
      const scopes = ALL_SOURCES.flatMap((source) => source.scopes);

      await search({ ...customer, amr: ['pat'], scopes });
      expect(areas('admin')).toEqual([]);

      asked = [];
      await search({ ...manager, amr: ['pat'], scopes });
      expect(areas('admin')).toContain('invoices');
      expect(areas('admin')).not.toContain('employee-profiles');
    });

    it('leaves names of related records out for a token without their scope', async () => {
      const pat = { ...admin, amr: ['pat'] };

      await search({ ...pat, scopes: ['invoices:admin', 'tickets:admin', 'users:admin'] }, 'acme', 'admin');

      for (const type of ['invoices', 'tickets', 'users'] as const) {
        expect(text(type, 'admin')).toContain('NULL AS "subtitle"');
      }

      expect(text('users', 'admin')).toContain('NULL AS "parentId"');

      asked = [];
      await search({ ...pat, scopes: ['invoices:admin', 'customer_profile:admin'] }, 'acme', 'admin');
      expect(text('invoices', 'admin')).not.toContain('NULL AS "subtitle"');
    });

    it('stays in the chosen area, which opens nothing to a customer', async () => {
      await search(admin, 'acme', 'customer');
      expect(areas('admin')).toEqual([]);

      asked = [];
      await search(admin, 'acme', 'admin');
      expect(areas('customer')).toEqual([]);

      asked = [];
      await expect(search(customer, 'acme', 'admin')).resolves.toEqual([]);
      expect(asked).toEqual([]);
    });

    it('is open to access tokens with its own scope and refuses unknown areas', async () => {
      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, QuickSearchController)).toEqual(['search:read']);
      await expect(new QuickSearchController(service).search({} as never, 'acme', 'all')).rejects.toThrow(
        'area must be one of: customer, admin',
      );
    });

    it('asks nobody without an account anything', async () => {
      await expect(search({ isApiKeyAuth: false })).resolves.toEqual([]);
      expect(asked).toEqual([]);
    });

    it('leaves out DATEV exports while they are switched off', async () => {
      datev.isEnabled.mockReturnValue(false);
      await search(admin);

      expect(areas('admin')).not.toContain('datev-exports');
    });

    it('hides drafts and finished records from customers like their lists', async () => {
      await search(customer);

      expect(text('invoices', 'customer')).toContain("IN ('issued'");
      expect(text('invoices', 'customer')).not.toContain("'draft'");
      expect(text('offers', 'customer')).not.toContain("'draft'");
      expect(text('documents', 'customer')).toContain("<> 'draft'");
      expect(text('documents', 'customer')).toContain('shared_with_customer');
    });

    it('reads no email address and no internal text for customers', async () => {
      await search(customer);

      // The login address channel is left out by its kind.
      for (const { sql } of asked)
        expect(sql.replace("'login_email'", '')).not.toMatch(
          /email|description|content|failure_reason|config_snapshot|credentials|auth_code|user_values/i,
        );
    });
  });

  describe('kinds of add-on modules', () => {
    it('are found only while the caller has the page of the module in that area', async () => {
      navigation.resolveForUser.mockResolvedValue({ customer: [{ id: 'networks' }], admin: [{ id: 'swarms' }] });
      await search(admin);

      const asModule = asked.filter(({ type }) => type.includes('.')).map(({ area, type }) => `${area} ${type}`);

      expect(asModule.sort()).toEqual(['admin container-manager.swarm', 'customer interconnect.network']);
      expect(navigation.resolveForUser).toHaveBeenCalledWith({ userId: OWN, isAdmin: true });
    });

    it('stay out when the pages are not available, without breaking the rest', async () => {
      navigation.resolveForUser.mockRejectedValue(new Error('down'));
      await search(customer);

      expect(areas('customer')).toContain('invoices');
      expect(areas('customer').filter((type) => type.includes('.'))).toEqual([]);
    });

    it('need a type of their module and a page', async () => {
      const [source] = INTERCONNECT_QUICK_SEARCH;

      modules.list.mockReturnValue([
        { key: 'other', quickSearch: [source] },
        { key: 'interconnect', quickSearch: [{ ...source, page: undefined }] },
        { key: 'without' },
      ]);
      await search(customer);

      expect(areas('customer').filter((type) => type.includes('.'))).toEqual([]);
    });

    it('ask once for the pages while someone types, per user', async () => {
      await search(customer);
      await search(customer, 'acme inc');
      expect(navigation.resolveForUser).toHaveBeenCalledTimes(1);

      await search({ ...customer, userId: 'aaaaaaaa-0000-4000-8000-000000000002' });
      expect(navigation.resolveForUser).toHaveBeenCalledTimes(2);
    });

    it('show presets of the operator, but none of other customers', async () => {
      await search(customer);

      for (const type of ['alert-manager.preset', 'network-manager.firewall-preset'] as const) {
        expect(text(type, 'customer')).toMatch(new RegExp(`user_id"? = '${OWN}' OR [^)]*user_id"? IS NULL`));
      }
    });
  });

  describe('MCP', () => {
    it('leaves out the kinds and names of areas an administrator switched off', async () => {
      await search({ ...admin, blockedAreas: ['invoices', 'customer_profile', 'domains'] });

      const kinds = new Set(asked.map(({ type }) => type));

      expect(kinds).not.toContain('invoices');
      expect(kinds).not.toContain('customer-profiles');
      expect(kinds).not.toContain('domain-manager.domain');
      expect(kinds).toContain('offers');
      expect(text('offers', 'admin')).toContain('NULL AS "subtitle"');
    });
  });

  it('puts exact numbers, names and addresses first and limits the whole list', async () => {
    rowsOf = ({ type, area }) =>
      Array.from({ length: 5 }, (_, position) => ({
        id: `${area}-${type}-${position}`,
        title: 'Hit',
        hitRank: type === 'vehicles' && position === 0 ? 0 : 2,
      }));
    const hits = await search(admin);

    expect(hits).toHaveLength(QUICK_SEARCH_MAX_HITS);
    expect(hits[0].id).toBe('admin-vehicles-0');
    expect(hits[1].type).toBe('services');
  });

  it('looks up host names and addresses only for text that is one', async () => {
    await search(customer, 'com');
    expect(text('services', 'customer')).not.toContain("publicIp') ILIKE");

    asked = [];
    await search(customer, '10.0.0');
    expect(text('services', 'customer')).toContain("publicIp') ILIKE '%10.0.0%'");
  });

  it('finds and shows international domain names in their own letters', async () => {
    rowsOf = ({ type }) => (type === 'domain-manager.domain' ? [{ id: 'd-1', title: 'xn--mller-kva.de' }] : []);

    await expect(search(customer, 'Müller.de')).resolves.toEqual([expect.objectContaining({ title: 'müller.de' })]);
    expect(text('domain-manager.domain', 'customer')).toContain("ILIKE '%xn--mller-kva.de%'");
  });

  describe('search index', () => {
    it('is asked with the tenant and never for customer records', async () => {
      await search(customer);
      expect(index.searchIds).not.toHaveBeenCalled();

      await search(admin);
      expect(index.searchIds).toHaveBeenCalled();

      for (const [, , options] of index.searchIds.mock.calls) expect(options).toMatchObject({ tenantId: 'tenant-a' });
    });

    it('only proposes ids: a stale or foreign one is read with the same conditions and is no hit', async () => {
      index.searchIds.mockImplementation(async (entityType: string) =>
        entityType === 'invoices' ? { ids: ['foreign', 'deleted'], total: 2 } : null,
      );

      // The database refuses both ids.
      await expect(search(admin)).resolves.toEqual([]);

      const query = text('invoices', 'admin');

      expect(query).toContain("IN ('foreign', 'deleted')");
      expect(query).toMatch(/tenant_id"? = 'tenant-a'/);
      expect(query).not.toContain("'%acme%'");
    });

    it('is replaced by the database when it is off, empty or failing', async () => {
      index.searchIds.mockResolvedValueOnce({ ids: [], total: 0 }).mockRejectedValue(new Error('down'));
      await search(admin);

      for (const query of asked) expect(query.text).toContain("ILIKE '%acme%'");
    });
  });

  it('looks for every word and takes wildcards literally', async () => {
    await search(customer, 'web 100%');

    expect(text('projects', 'customer')).toContain("ILIKE '%web%'");
    expect(text('projects', 'customer')).toContain("ILIKE '%100\\%%'");
    expect(asked[0].sql).toMatch(/LIMIT 5$/);
  });

  it('sends the text only as a parameter', async () => {
    await search(admin, "x' OR 1=1 --");

    for (const { sql } of asked) expect(sql).not.toContain('1=1');
  });

  it('does not search for less than two characters', async () => {
    await expect(search(admin, 'a')).resolves.toEqual([]);
    expect(asked).toEqual([]);
  });

  it('returns the display fields only', async () => {
    rowsOf = ({ type }) =>
      type === 'services'
        ? [
            {
              id: 'i-1',
              title: ' Shop ',
              subtitle: 'Server S',
              number: 'SUB-1',
              parentId: 's-1',
              section: 'detail',
              x: 1,
            },
            { id: 'i-2', title: null },
          ]
        : [];

    await expect(search(customer)).resolves.toEqual([
      {
        type: 'services',
        area: 'customer',
        id: 'i-1',
        title: 'Shop',
        subtitle: 'Server S',
        number: 'SUB-1',
        parentId: 's-1',
        itemId: null,
        swarmId: null,
        section: 'detail',
      },
    ]);
  });

  it('keeps the other groups when one fails, and fails when all do', async () => {
    rowsOf = ({ type }) => {
      if (type === 'services') throw new Error('broken');

      return type === 'projects' ? [{ id: 'p-1', title: 'Acme' }] : [];
    };

    await expect(search(customer)).resolves.toHaveLength(1);

    asked = [];

    rowsOf = () => {
      throw new Error('broken');
    };

    await expect(search(customer)).rejects.toThrow('Quick search failed');
  });
});
