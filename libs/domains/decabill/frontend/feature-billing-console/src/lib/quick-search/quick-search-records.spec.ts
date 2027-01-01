import '@angular/localize/init';

import type {
  QuickSearchArea,
  QuickSearchRecord,
  QuickSearchRecordType,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { consoleModeOfUrl } from '../container/console-mode';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';

import type { ModuleQuickSearchKinds, QuickSearchLink } from './quick-search-kinds.types';
import { quickSearchRecordKinds, quickSearchRecordLink } from './quick-search-records';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const record = (
  type: QuickSearchRecordType,
  area: QuickSearchArea,
  extra: Partial<QuickSearchRecord> = {},
): QuickSearchRecord => ({
  type,
  area,
  id: 'id-1',
  title: 'Title',
  subtitle: null,
  number: 'NO-1',
  parentId: 'parent-1',
  itemId: null,
  section: null,
  ...extra,
});
const url = (
  hit: QuickSearchRecord,
  link: (hit: QuickSearchRecord) => QuickSearchLink = quickSearchRecordLink,
): string => {
  const { commands, queryParams } = link(hit);

  return commands.join('/') + (queryParams ? `?${new URLSearchParams(queryParams)}` : '');
};

describe('quickSearchRecordLink', () => {
  it('stays in the area of the record, so the console mode follows', () => {
    const types = Object.keys(quickSearchRecordKinds()) as QuickSearchRecordType[];

    for (const type of types) {
      expect(consoleModeOfUrl(url(record(type, 'admin')))).toBe('admin');
      expect(consoleModeOfUrl(url(record(type, 'customer')))).toBe('user');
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
    expect(url(hit)).toBe(expected);
  });
});

describe('quick search kinds of the modules', () => {
  const kinds: ModuleQuickSearchKinds = Object.assign(
    {},
    ...FIRST_PARTY_CONTRIBUTOR_UI_MODULES.map((module) => module.quickSearchKinds?.() ?? {}),
  );
  const moduleUrl = (type: string, area: QuickSearchArea, extra: Partial<QuickSearchRecord> = {}): string =>
    url(record(type as QuickSearchRecordType, area, { itemId: 'item-1', ...extra }), kinds[type].link);

  it('names every kind the backend modules answer with', () => {
    expect(Object.keys(kinds).sort()).toEqual([
      'alert-manager.channel',
      'alert-manager.preset',
      'application-store.installation',
      'backup-manager.plan',
      'backup-manager.target',
      'container-manager.swarm',
      'dns-manager.subdomain',
      'dns-manager.zone',
      'domain-manager.domain',
      'interconnect.network',
      'network-manager.firewall-preset',
      'network-manager.ips-preset',
    ]);
  });

  it('stays in the area of the record', () => {
    for (const type of Object.keys(kinds)) {
      expect(consoleModeOfUrl(moduleUrl(type, 'admin'))).toBe('admin');
      expect(consoleModeOfUrl(moduleUrl(type, 'customer'))).toBe('user');
    }
  });

  it.each([
    ['domain-manager.domain', 'customer', '/addons/registered-domains/id-1'],
    ['domain-manager.domain', 'admin', '/administration/extensions/registered-domains/id-1'],
    ['dns-manager.zone', 'customer', '/addons/domains/id-1'],
    ['dns-manager.zone', 'admin', '/administration/dns-zones/id-1'],
    ['dns-manager.subdomain', 'customer', '/subscriptions/parent-1/services/item-1/dns-manager'],
    ['interconnect.network', 'customer', '/addons/networks/id-1'],
    ['container-manager.swarm', 'admin', '/administration/extensions/swarms/id-1'],
    ['backup-manager.plan', 'admin', '/administration/subscriptions/parent-1/services/item-1/backups'],
    ['backup-manager.target', 'customer', '/addons/backup-targets'],
    ['application-store.installation', 'customer', '/subscriptions/parent-1/services/item-1/application-store'],
    ['alert-manager.preset', 'admin', '/administration/extensions/alert-presets'],
    ['network-manager.ips-preset', 'customer', '/addons/ips-presets'],
  ] as const)('%s (%s)', (type, area, expected) => {
    expect(moduleUrl(type, area)).toBe(expected);
  });

  it('opens the list when the service of a record is unknown', () => {
    expect(moduleUrl('backup-manager.plan', 'customer', { itemId: null })).toBe('/addons/backups');
  });
});
