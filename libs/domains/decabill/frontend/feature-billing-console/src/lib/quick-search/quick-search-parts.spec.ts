import type { QuickSearchedRecord } from '@forepath/decabill/frontend/util-contributor-host';

import { consoleModeOfUrl } from '../container/console-mode';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';

import type { ModuleQuickSearchKinds } from './quick-search-kinds.types';
import { QUICK_SEARCH_PARTS } from './quick-search-parts';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

type Kinds = ModuleQuickSearchKinds;

const record = (
  type: string,
  area: 'customer' | 'admin',
  extra: Partial<QuickSearchedRecord> = {},
): QuickSearchedRecord => ({
  type,
  area,
  id: 'id-1',
  title: 'Title',
  number: 'NO-1',
  parentId: 'parent-1',
  itemId: null,
  section: null,
  ...extra,
});
const url = (
  kinds: Record<string, { link: (hit: never) => ReturnType<Kinds[string]['link']> }>,
  hit: QuickSearchedRecord,
) => {
  const { commands, queryParams } = kinds[hit.type].link(hit as never);

  return commands.join('/') + (queryParams ? `?${new URLSearchParams(queryParams)}` : '');
};

describe('kinds of records in the quick search', () => {
  const lists = QUICK_SEARCH_PARTS.map(({ kinds }) => kinds?.() ?? {});
  const kinds = Object.assign({}, ...lists);

  it('belong to one area each', () => {
    expect(lists.flatMap((list) => Object.keys(list))).toHaveLength(30);
    expect(Object.keys(kinds)).toHaveLength(30);
  });

  it('stay in the area of the record, so the console mode follows', () => {
    for (const type of Object.keys(kinds)) {
      expect(consoleModeOfUrl(url(kinds, record(type, 'admin')))).toBe('admin');
      expect(consoleModeOfUrl(url(kinds, record(type, 'customer')))).toBe('user');
    }
  });

  it.each([
    [record('services', 'customer', { section: 'detail' }), '/subscriptions/parent-1/services/id-1'],
    [record('services', 'customer'), '/orders/subscriptions?sub-q=NO-1'],
    [record('invoices', 'customer', { section: 'history' }), '/invoices?tab=history&hist-q=NO-1'],
    [record('invoices', 'customer', { section: 'open' }), '/invoices?tab=open&open-q=NO-1'],
    [record('offers', 'customer', { section: 'open' }), '/offers?tab=open&pend-q=NO-1'],
    [record('tickets', 'customer'), '/projects/parent-1/board'],
    [record('services', 'admin', { section: 'detail' }), '/administration/subscriptions/parent-1/services/id-1'],
    [record('invoices', 'admin'), '/administration/billing?perspective=customer&inv-q=NO-1'],
    [record('supplier-invoices', 'admin'), '/administration/billing?perspective=supplier&sinv-q=NO-1'],
    [record('shipments', 'customer'), '/orders/shipments'],
    [record('shipments', 'admin'), '/administration/shipments?ashp-q=NO-1'],
    [record('cloud-accounts', 'customer'), '/cloud-accounts/id-1'],
    [record('dns-accounts', 'customer'), '/cloud-accounts/dns/id-1'],
    [record('dns-accounts', 'admin'), '/administration/customer-profiles/parent-1/dns-accounts'],
    [record('cloud-accounts', 'admin', { parentId: null }), '/administration/customer-profiles'],
    [record('inventory-articles', 'admin'), '/administration/inventory/articles/id-1'],
    [record('inventory-warehouses', 'admin'), '/administration/inventory?warehouse=id-1'],
    [record('vehicles', 'admin'), '/administration/vehicles/id-1'],
    [record('employee-profiles', 'admin'), '/administration/employee-profiles/id-1'],
    [record('service-plans', 'admin', { number: null }), '/administration/service-plans?q=Title'],
    [record('users', 'admin', { parentId: null }), '/users'],
  ])('%#: %s', (hit, expected) => {
    expect(url(kinds, hit)).toBe(expected);
  });
});

describe('texts of pages in the quick search', () => {
  it('belong to one area each, those behind a parameter have a name', () => {
    const texts = QUICK_SEARCH_PARTS.map(({ pageTexts }) => pageTexts?.() ?? {});
    const all = Object.assign({}, ...texts);

    expect(texts.flatMap((list) => Object.keys(list))).toHaveLength(Object.keys(all).length);

    for (const path of QUICK_SEARCH_PARTS.flatMap(({ parameterPages = [] }) => parameterPages)) {
      expect(all[path]?.label).toEqual(expect.any(String));
    }
  });
});

describe('quick search kinds of the modules', () => {
  const kinds: Kinds = Object.assign(
    {},
    ...FIRST_PARTY_CONTRIBUTOR_UI_MODULES.map((module) => module.quickSearchKinds?.() ?? {}),
  );
  const moduleUrl = (type: string, area: 'customer' | 'admin', extra: Partial<QuickSearchedRecord> = {}): string =>
    url(kinds, record(type, area, { itemId: 'item-1', ...extra }));

  it('names every kind the backend modules answer with', () => {
    expect(Object.keys(kinds).sort()).toEqual([
      'application-store.installation',
      'backup-manager.plan',
      'backup-manager.target',
    ]);
  });

  it('stays in the area of the record', () => {
    for (const type of Object.keys(kinds)) {
      expect(consoleModeOfUrl(moduleUrl(type, 'admin'))).toBe('admin');
      expect(consoleModeOfUrl(moduleUrl(type, 'customer'))).toBe('user');
    }
  });

  it.each([
    ['backup-manager.plan', 'admin', '/administration/subscriptions/parent-1/services/item-1/backups'],
    ['backup-manager.target', 'customer', '/addons/backup-targets'],
    ['application-store.installation', 'customer', '/subscriptions/parent-1/services/item-1/application-store'],
  ] as const)('%s (%s)', (type, area, expected) => {
    expect(moduleUrl(type, area)).toBe(expected);
  });

  it('opens the list when the service of a record is unknown', () => {
    expect(moduleUrl('backup-manager.plan', 'customer', { itemId: null })).toBe('/addons/backups');
  });
});
