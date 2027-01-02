import '@angular/localize/init';

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DECABILL_PLATFORM_ACTION_LINKS, decabillActionCenterPresenters } from './decabill-action-center.presenters';

const DECABILL_DIR = join(__dirname, '../../../../..');
const BILLING_MANAGER_DIR = join(DECABILL_DIR, 'backend/feature-billing-manager/src/lib');

/** Item types declared by the billing manager and its add-ons (the backend is the source of truth). */
function backendTypes(): string[] {
  const types = readFileSync(join(BILLING_MANAGER_DIR, 'action-center/decabill-action-center.types.ts'), 'utf-8');
  const conditions = [
    join(BILLING_MANAGER_DIR, 'service-conditions/constants/service-conditions.constants.ts'),
    ...readdirSync(join(DECABILL_DIR, 'contributors'))
      .map((key) => join(DECABILL_DIR, 'contributors', key, 'backend/src/constants'))
      .filter((folder) => existsSync(folder))
      .flatMap((folder) => readdirSync(folder).map((file) => join(folder, file)))
      .filter((file) => file.endsWith('-conditions.constants.ts')),
  ];

  return [
    ...[...types.matchAll(/'(decabill\.[a-z_.]+)'/g)].map((match) => match[1]),
    ...conditions.flatMap((file) =>
      [...readFileSync(file, 'utf-8').matchAll(/^ +name: '([a-z_]+)'/gm)].map(
        (match) => `decabill.services.${match[1]}`,
      ),
    ),
  ];
}

describe('decabillActionCenterPresenters', () => {
  const set = decabillActionCenterPresenters();

  it('presents every item type of the billing manager', () => {
    const types = backendTypes();

    expect(types.length).toBeGreaterThan(30);
    expect(types.filter((type) => !set.types[type])).toEqual([]);
    expect(Object.keys(set.types).filter((type) => !types.includes(type))).toEqual([]);
  });

  it('shows the verification error of invalid customer cloud accounts as text', () => {
    const presenter = set.types['decabill.subscriptions.customer_cloud_account_invalid'];
    const item = { id: 'i1', params: { customer: 'ACME', error: 'credentials_rejected' } } as never;

    expect(presenter.itemMeta?.(item, {} as never)).toBe('ACME, The provider rejected the credentials.');
  });

  it.each(['decabill.subscriptions.left_in_customer_cloud', 'decabill.subscriptions.server_deletion_failed'])(
    'opens the searched subscriptions list for %s, as ended services have no page',
    (type) => {
      const item = { id: 'i1', params: { number: 'SUB-1' } } as never;

      expect(set.types[type].itemLink?.(item, {} as never)).toEqual({
        commands: ['/administration/subscriptions'],
        queryParams: { 'sub-q': 'SUB-1' },
      });
    },
  );

  it('names every category the billing manager reports', () => {
    const file = readFileSync(
      join(
        __dirname,
        '../../../../../backend/feature-billing-manager/src/lib/action-center/billing-setup.action-source.ts',
      ),
      'utf-8',
    );

    expect(file).toContain("category: 'accounting'");
    expect(Object.keys(set.categories ?? {})).toEqual(
      expect.arrayContaining([
        'receivables',
        'offers',
        'payables',
        'customers',
        'subscriptions',
        'inventory',
        'accounting',
        'fleet',
        'employees',
      ]),
    );
  });

  it('links staff to-dos to the Employees page (by number once a profile exists)', () => {
    const presenter = set.types['decabill.employees.incomplete'];
    const item = (params: Record<string, unknown>) =>
      ({ id: 'e', params, occurredAt: null, silencedBy: null }) as never;

    expect(presenter.itemTitle?.(item({ name: 'Ada Admin', email: 'a@x.io' }), {} as never)).toBe('Ada Admin');
    expect(presenter.itemMeta?.(item({ missing: true, email: 'm@x.io' }), {} as never)).toBe('No employee profile yet');
    expect(presenter.itemLink?.(item({ number: 'EMP-000001', missing: false }), {} as never)).toEqual({
      commands: ['/administration/employee-profiles'],
      queryParams: { q: 'EMP-000001' },
    });
  });

  it('shows the VAT return result in the currency the item reports', () => {
    const presenter = set.types['decabill.accounting.vat_return_due'];
    const format = { money: jest.fn((value: string, currency: string) => `${currency} ${value}`) };
    const item = (params: Record<string, string>) => ({ id: 'v', params, occurredAt: null, silencedBy: null });

    expect(presenter.itemMeta?.(item({ resultAmount: '12.00', currency: 'CHF' }), format as never)).toBe('CHF 12.00');
    expect(presenter.itemMeta?.(item({}), format as never)).toBeNull();
  });

  it('deep-links records by number', () => {
    const presenter = set.types['decabill.invoices.unsent'];
    const item = { id: 'i', params: { number: 'R-1' }, occurredAt: null, silencedBy: null };

    expect(presenter.itemLink?.(item, {} as never)).toEqual({
      commands: ['/administration/billing'],
      queryParams: { 'inv-q': 'R-1' },
    });
    expect(set.types['decabill.payables.due'].itemLink?.(item, {} as never)).toEqual({
      commands: ['/administration/billing'],
      queryParams: { perspective: 'supplier', 'sinv-q': 'R-1' },
    });
    expect(DECABILL_PLATFORM_ACTION_LINKS.emailSettings.commands).toEqual(['/administration/settings']);
  });

  it('links service to-dos of the host management add-ons to their tab', () => {
    const item = (params: Record<string, unknown>) =>
      ({ id: 'item-1', params, occurredAt: null, silencedBy: null }) as never;
    const service = { subscriptionId: 'sub-1', itemId: 'item-1', number: 'SUB-1', label: 'web-1', customer: 'ACME' };

    expect(set.types['decabill.services.antivirus_threats'].itemLink?.(item(service), {} as never)).toEqual({
      commands: ['/administration/subscriptions', 'sub-1', 'services', 'item-1', 'antivirus'],
      queryParams: undefined,
    });
    expect(set.types['decabill.services.reboot_required'].itemLink?.(item(service), {} as never)).toEqual({
      commands: ['/administration/subscriptions', 'sub-1', 'services', 'item-1', 'update-manager'],
      queryParams: undefined,
    });
    expect(set.types['decabill.services.interconnect_link_down'].itemLink?.(item(service), {} as never)).toEqual({
      commands: ['/administration/subscriptions', 'sub-1', 'services', 'item-1', 'interconnect'],
      queryParams: undefined,
    });
    expect(
      set.types['decabill.services.interconnect_link_down'].itemMeta?.(item({ ...service, count: 2 }), {} as never),
    ).toBe('2 links down, SUB-1, ACME');
    expect(set.types['decabill.services.antivirus_scanner_down'].itemTitle?.(item(service), {} as never)).toBe('web-1');
    expect(
      set.types['decabill.services.security_updates_pending'].itemMeta?.(item({ ...service, count: 4 }), {} as never),
    ).toBe('4 security updates, SUB-1, ACME');
    expect(set.types['decabill.services.antivirus_threats'].itemMeta?.(item(service), {} as never)).toBe('SUB-1, ACME');
    expect(set.types['decabill.services.antivirus_signatures_outdated'].itemLink?.(item({}), {} as never)).toEqual({
      commands: ['/administration/subscriptions'],
      queryParams: undefined,
    });
  });

  it('deep-links dunning, collection and suspended services', () => {
    const item = (params: Record<string, string>) => ({ id: 'x', params, occurredAt: null, silencedBy: null });

    expect(set.types['decabill.dunning.due'].link?.({} as never)).toEqual({
      commands: ['/administration/dunning', 'proposals'],
      queryParams: undefined,
    });
    expect(
      set.types['decabill.dunning.notices_unsent'].itemLink?.(
        item({ number: 'M-1', invoiceNumber: 'R-7' }),
        {} as never,
      ),
    ).toEqual({ commands: ['/administration/billing'], queryParams: { 'inv-q': 'R-7' } });
    expect(
      set.types['decabill.collection.failed'].itemLink?.(item({ caseId: 'c-1', number: 'IK-1' }), {} as never),
    ).toEqual({
      commands: ['/administration/dunning', 'collection'],
      queryParams: { 'col-q': 'IK-1', case: 'c-1' },
    });
    expect(set.types['decabill.dunning.due'].itemLink?.(item({ number: 'R-9' }), {} as never)).toEqual({
      commands: ['/administration/dunning', 'proposals'],
      queryParams: { 'prop-q': 'R-9' },
    });
    expect(set.types['decabill.dunning.ready_for_collection'].itemLink?.(item({ number: 'R-9' }), {} as never)).toEqual(
      { commands: ['/administration/dunning', 'cases'], queryParams: { 'case-q': 'R-9' } },
    );
    expect(
      set.types['decabill.subscriptions.services_suspended'].itemLink?.(
        item({ subscriptionId: 's-1', itemId: 'i-1' }),
        {} as never,
      ),
    ).toEqual({
      commands: ['/administration/subscriptions', 's-1', 'services', 'i-1', 'details'],
      queryParams: undefined,
    });
  });

  it('deep-links fleet items into the vehicles section', () => {
    const item = (params: Record<string, string>, id = 'x') => ({ id, params, occurredAt: null, silencedBy: null });

    expect(
      set.types['decabill.vehicles.maintenance_overdue'].itemLink?.(item({ vehicleId: 'v-1' }), {} as never),
    ).toEqual({ commands: ['/administration/vehicles', 'maintenance'], queryParams: { vehicleId: 'v-1' } });
    expect(set.types['decabill.vehicles.licence_check_due'].link?.({} as never)).toEqual({
      commands: ['/administration/vehicles', 'drivers'],
      queryParams: undefined,
    });
    expect(set.types['decabill.vehicles.trips_incomplete'].link?.({} as never)).toEqual({
      commands: ['/administration/vehicles', 'logbook'],
      queryParams: { status: 'incomplete' },
    });
    expect(set.types['decabill.vehicles.accidents_open'].itemLink?.(item({}, 'acc-1'), {} as never)).toEqual({
      commands: ['/administration/vehicles', 'accidents'],
      queryParams: { accidentId: 'acc-1' },
    });
  });

  it('presents orders awaiting confirmation', () => {
    const format = { money: jest.fn((value: string, currency: string) => `${currency} ${value}`) };
    const item = (params: Record<string, string>) => ({ id: 'o', params, occurredAt: null, silencedBy: null });
    const plans = set.types['decabill.subscriptions.confirmation_pending'];
    const orders = set.types['decabill.orders.confirmation_pending'];
    const planItem = item({ customer: 'ACME', label: 'Router', number: 'SUB-1', subscriptionId: 's-1' });
    const orderItem = item({ number: 'ORD-2026-00001', customer: 'ACME', totalNet: '99.00', currency: 'EUR' });

    expect(plans.itemTitle?.(planItem, format as never)).toBe('ACME, Router');
    expect(plans.itemMeta?.(planItem, format as never)).toBe('SUB-1');
    expect(plans.link?.({} as never)).toEqual({ commands: ['/administration/subscriptions'], queryParams: undefined });
    expect(orders.itemTitle?.(orderItem, format as never)).toBe('ORD-2026-00001, ACME');
    expect(orders.itemMeta?.(orderItem, format as never)).toBe('EUR 99.00');
    expect(orders.itemLink?.(orderItem, {} as never)).toEqual({
      commands: ['/administration/article-orders'],
      queryParams: { 'ord-q': 'ORD-2026-00001' },
    });
  });
});
