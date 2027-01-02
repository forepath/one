import type { HostQuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { UserRole } from '@forepath/shared/backend/util-access';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Logger } from '@nestjs/common';

import { QUICK_SEARCH_MAX_HITS } from '../constants/quick-search.constants';
import type { QuickSearchUser } from '../types/quick-search.types';

import { QuickSearchService } from './quick-search.service';

const customer: QuickSearchUser = { userId: 'u-1', userRole: UserRole.USER, isApiKeyAuth: false, amr: ['pwd'] };
const admin: QuickSearchUser = { ...customer, userRole: UserRole.ADMIN };
const source = (area: 'customer' | 'admin', type: string, more = {}): HostQuickSearchSource => ({
  area,
  type,
  scopes: [`${type}:${area === 'admin' ? 'admin' : 'read'}`],
  scoped: jest.fn(),
  select: { id: `${type}.id`, title: `${type}.name` },
  columns: [],
  orderBy: '',
  ...more,
});
const indexed = (entityType: string) => ({ index: { entityType, idColumn: 'id', fields: ['name'] } });

describe('QuickSearchService', () => {
  const listRows = jest.fn();
  const listFor = jest.fn();
  const searchIds = jest.fn();
  const isDatevEnabled = jest.fn();
  const listAddonSources = jest.fn();
  const sources = [
    source('admin', 'datev-exports', { isEnabled: isDatevEnabled }),
    source('admin', 'invoices', indexed('invoices')),
    source('customer', 'invoices'),
    source('customer', 'services'),
  ];
  const service = new QuickSearchService(
    { listRows } as never,
    { listFor } as never,
    { listSources: () => sources, listAddonSources } as never,
    { searchIds } as never,
  );
  const search = async (user = admin, query = 'acme', area?: 'customer' | 'admin') =>
    await runWithTenantId('t-1', async () => await service.search(user, query, area));
  // Several are asked at the same time.
  const asked = (): string[] => listRows.mock.calls.map(([{ area, type }]) => `${area} ${type}`).sort();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    listRows.mockReset().mockResolvedValue([]);
    listFor.mockReset().mockResolvedValue(new Set(['customer:domains']));
    searchIds.mockReset().mockResolvedValue(null);
    isDatevEnabled.mockReset().mockReturnValue(true);
    listAddonSources.mockReset().mockReturnValue([]);
  });

  afterAll(() => jest.restoreAllMocks());

  it('asks only sources the caller may use', async () => {
    await search(customer);
    expect(asked()).toEqual(['customer invoices', 'customer services']);

    listRows.mockClear();
    await search();
    expect(asked()).toEqual(['admin datev-exports', 'admin invoices', 'customer invoices', 'customer services']);

    for (const [, , , { userId }] of listRows.mock.calls) expect(userId).toBe('u-1');
  });

  it('leaves out kinds that are switched off', async () => {
    isDatevEnabled.mockReturnValue(false);
    await search();

    expect(asked()).not.toContain('admin datev-exports');
  });

  it('stays in the chosen area, which opens nothing to a customer', async () => {
    await search(admin, 'acme', 'customer');
    expect(asked()).toEqual(['customer invoices', 'customer services']);

    listRows.mockClear();
    await expect(search(customer, 'acme', 'admin')).resolves.toEqual([]);
    expect(listRows).not.toHaveBeenCalled();
  });

  it('asks nothing for a token that may only use the search, nor for less than two characters', async () => {
    await expect(search({ ...admin, amr: ['pat'], scopes: ['search:read'] })).resolves.toEqual([]);
    await expect(search(admin, 'a')).resolves.toEqual([]);

    expect(listRows).not.toHaveBeenCalled();
    expect(searchIds).not.toHaveBeenCalled();
  });

  it('asks add-ons for their own kinds while the caller has their page', async () => {
    listAddonSources.mockReturnValue([
      {
        key: 'domain-manager',
        sources: [
          source('customer', 'domain-manager.domain', { page: 'domains' }),
          source('customer', 'domain-manager.record', { page: 'records' }),
          source('customer', 'domain-manager.nowhere'),
          source('customer', 'other.domain', { page: 'domains' }),
        ],
      },
    ]);
    await search(customer);

    expect(asked()).toEqual(['customer domain-manager.domain', 'customer invoices', 'customer services']);
  });

  describe('search index', () => {
    const idsOfInvoices = (): unknown =>
      listRows.mock.calls.find(([{ area, type }]) => `${area} ${type}` === 'admin invoices')?.[3].ids;

    it('proposes ids of the tenant', async () => {
      searchIds.mockResolvedValue({ ids: ['i-1'], total: 1 });
      await search();

      expect(searchIds.mock.calls).toEqual([['invoices', 'acme', { tenantId: 't-1', limit: 50, fields: ['name'] }]]);
      expect(idsOfInvoices()).toEqual(['i-1']);
    });

    it.each([
      ['off', () => searchIds.mockResolvedValue(null)],
      ['empty', () => searchIds.mockResolvedValue({ ids: [], total: 0 })],
      ['failing', () => searchIds.mockRejectedValue(new Error('down'))],
    ])('is replaced by the database when it is %s', async (_, prepare) => {
      prepare();
      await search();

      expect(idsOfInvoices()).toBeNull();
    });
  });

  it('puts exact numbers, names and addresses first and limits the whole list', async () => {
    listRows.mockImplementation(async ({ area, type }: HostQuickSearchSource) =>
      Array.from({ length: 15 }, (_, position) => ({
        id: `${area}-${type}-${position}`,
        title: 'Hit',
        hitRank: type === 'datev-exports' && position === 0 ? 0 : 2,
      })),
    );
    const hits = await search();

    expect(hits).toHaveLength(QUICK_SEARCH_MAX_HITS);
    expect(hits[0].id).toBe('admin-datev-exports-0');
    expect(hits[1].id).toBe('customer-services-0');
  });

  it('keeps the other groups when one fails, and fails when all do', async () => {
    listRows.mockRejectedValueOnce(new Error('broken')).mockResolvedValue([{ id: 'i-1', title: 'Acme' }]);
    await expect(search(customer)).resolves.toHaveLength(1);

    listRows.mockRejectedValue(new Error('broken'));
    await expect(search(customer)).rejects.toThrow('Quick search failed');
  });
});
