import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, type Params } from '@angular/router';
import { PROFILE_DIRECTORY } from '@decabill/profiles-api';
import {
  AdminBillingFacade,
  AdminBillingService,
  AdminInvoiceManagerFacade,
  AdminSupplierInvoiceManagerFacade,
  AdminSupplierInvoicesService,
  BillingCapabilitiesFacade,
  InvoicesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { BehaviorSubject, map, of } from 'rxjs';

import { AdminBillingPageComponent } from './admin-billing-page.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
}));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

/** Facade / service stub: unknown members are spies returning `of([])` that can also be subscribed to. */
function stub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key) => {
      if (typeof key !== 'string' || key === 'then') return undefined;

      if (!(key in target)) {
        const fn = jest.fn(() => of([]));

        Object.assign(fn, {
          subscribe: (...args: unknown[]) => (of([]).subscribe as (...a: unknown[]) => unknown)(...args),
          pipe: (...ops: unknown[]) => (of([]).pipe as (...o: unknown[]) => unknown)(...ops),
        });
        target[key] = fn;
      }

      return target[key];
    },
  });
}

/** Embedded mode (profile Invoices tab): logic only, the template is replaced by an empty one. */
describe('AdminBillingPageComponent (embedded in a profile)', () => {
  let billingService: Record<string, jest.Mock>;
  let billingFacade: Record<string, jest.Mock>;
  let invoiceFacade: Record<string, jest.Mock>;
  let supplierFacade: Record<string, jest.Mock>;
  let authFacade: Record<string, jest.Mock>;
  let supplierProfiles: Record<string, jest.Mock>;

  beforeEach(() => {
    billingService = {
      previewTax: jest.fn(() => of({ rates: { standard: 19, reduced: 7 } })),
      listUserSubscriptions: jest.fn(() => of([{ id: 'sub-1' }])),
    };
    billingFacade = { loadSummary: jest.fn(), loadStatisticsSummary: jest.fn() };
    invoiceFacade = { loadInvoices: jest.fn() };
    supplierFacade = { loadInvoices: jest.fn(), loadSummary: jest.fn() };
    authFacade = { loadUsers: jest.fn() };
    supplierProfiles = { listSuppliers: jest.fn(() => of({ items: [], total: 0 })) };

    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: AdminBillingService, useValue: stub(billingService) },
        { provide: AdminSupplierInvoicesService, useValue: stub() },
        { provide: offeredToken(PROFILE_DIRECTORY), useValue: stub(supplierProfiles) },
        { provide: AdminBillingFacade, useValue: stub(billingFacade) },
        {
          provide: AdminInvoiceManagerFacade,
          useValue: stub({
            ...invoiceFacade,
            invoices$: of([]),
            total$: of(0),
            error$: of(null),
            mutationError$: of(null),
          }),
        },
        {
          provide: AdminSupplierInvoiceManagerFacade,
          useValue: stub({
            ...supplierFacade,
            invoices$: of([]),
            total$: of(0),
            error$: of(null),
            mutationError$: of(null),
          }),
        },
        { provide: InvoicesFacade, useValue: stub() },
        {
          provide: BillingCapabilitiesFacade,
          useValue: stub({ accountingEnabled$: of(false), postalDeliveryAvailable$: of(false) }),
        },
        { provide: AuthenticationFacade, useValue: stub({ ...authFacade, users$: of([]) }) },
      ],
    });
    TestBed.overrideComponent(AdminBillingPageComponent, {
      set: { template: '', templateUrl: undefined, imports: [], styleUrl: undefined, styles: [] },
    });
  });

  function create(inputs: { embeddedUserId?: string | null; embeddedSupplierId?: string | null } = {}) {
    const fixture = TestBed.createComponent(AdminBillingPageComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('customer profile: loads only its invoices (userId), forced customer perspective, no dashboard loads', () => {
    const component = create({ embeddedUserId: 'u-1' });

    expect(component.embedded()).toBe(true);
    expect(component.billingPerspective()).toBe('customer');
    expect(component.mobilePanel()).toBe('invoices');
    expect(invoiceFacade['loadInvoices']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-1', page: 1 }));
    expect(supplierFacade['loadInvoices']).not.toHaveBeenCalled();
    expect(billingFacade['loadSummary']).not.toHaveBeenCalled();
    expect(billingFacade['loadStatisticsSummary']).not.toHaveBeenCalled();
    expect(authFacade['loadUsers']).not.toHaveBeenCalled();
    expect(billingService['previewTax']).toHaveBeenCalledWith({ userId: 'u-1' });

    // Reloads after a bulk / row action keep the filter.
    invoiceFacade['loadInvoices'].mockClear();
    component.invoicePaging.reload();
    expect(invoiceFacade['loadInvoices']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-1' }));
  });

  it('customer profile: the create dialog presets the customer (subscriptions, tax rates) as a customer invoice', () => {
    const component = create({ embeddedUserId: 'u-1' });

    billingService['previewTax'].mockClear();
    component.openCreateModal();

    expect(component.createInvoiceType).toBe('customer');
    expect(component.createUserId).toBe('u-1');
    expect(component.createSupplierId).toBe('');
    expect(billingService['listUserSubscriptions']).toHaveBeenCalledWith('u-1', { limit: 100 });
    expect(component.createInvoiceSubscriptions()).toEqual([{ id: 'sub-1' }]);
    expect(billingService['previewTax']).toHaveBeenCalledTimes(1);
    expect(billingService['previewTax']).toHaveBeenCalledWith({ userId: 'u-1' });
  });

  it('supplier profile: loads only its supplier invoices (supplierId), no customer invoices, preset supplier', () => {
    const component = create({ embeddedSupplierId: 's-1' });

    expect(component.embedded()).toBe(true);
    expect(component.billingPerspective()).toBe('supplier');
    expect(supplierFacade['loadInvoices']).toHaveBeenCalledWith(
      expect.objectContaining({ supplierId: 's-1', page: 1 }),
    );
    expect(invoiceFacade['loadInvoices']).not.toHaveBeenCalled();
    expect(supplierFacade['loadSummary']).not.toHaveBeenCalled();
    expect(supplierProfiles['listSuppliers']).not.toHaveBeenCalled();

    supplierFacade['loadInvoices'].mockClear();
    component.supplierInvoicePaging.reload();
    expect(supplierFacade['loadInvoices']).toHaveBeenCalledWith(expect.objectContaining({ supplierId: 's-1' }));

    component.openCreateModal();

    expect(component.createInvoiceType).toBe('supplier');
    expect(component.createSupplierId).toBe('s-1');
    expect(component.createUserId).toBe('');
    expect(billingService['listUserSubscriptions']).not.toHaveBeenCalled();
  });

  it('embedded: the customer / supplier column is left out (every row is that profile)', () => {
    expect(
      create({ embeddedUserId: 'u-1' })
        .invoiceTableColumns()
        .map((c) => c.id),
    ).not.toContain('customer');
    expect(
      create({ embeddedSupplierId: 's-1' })
        .supplierInvoiceTableColumns()
        .map((c) => c.id),
    ).not.toContain('supplier');

    const routed = create();

    expect(routed.invoiceTableColumns()).toBe(routed.invoiceColumns);
    expect(routed.supplierInvoiceTableColumns()).toBe(routed.supplierInvoiceColumns);
  });

  it('routed page (no embedded inputs): unfiltered lists, dashboard loads, empty create form', () => {
    const component = create();

    expect(component.embedded()).toBe(false);
    expect(component.billingPerspective()).toBe('customer');
    expect(component.mobilePanel()).toBe('overview');
    expect(invoiceFacade['loadInvoices']).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
    expect(invoiceFacade['loadInvoices'].mock.calls.every(([q]) => !('userId' in q))).toBe(true);
    expect(supplierFacade['loadInvoices']).not.toHaveBeenCalled();
    expect(billingFacade['loadSummary']).toHaveBeenCalled();
    expect(billingFacade['loadStatisticsSummary']).toHaveBeenCalled();
    expect(authFacade['loadUsers']).toHaveBeenCalled();

    component.openCreateModal();

    expect(component.createUserId).toBe('');
    expect(component.createSupplierId).toBe('');
    expect(billingService['listUserSubscriptions']).not.toHaveBeenCalled();

    component.onBillingPerspectiveChange('supplier');
    TestBed.tick();

    expect(supplierFacade['loadInvoices']).toHaveBeenCalled();
    expect(supplierFacade['loadInvoices'].mock.calls.every(([q]) => !('supplierId' in q))).toBe(true);
  });

  it('follows links into a perspective while it is open, and keeps the one the user chose afterwards', () => {
    const params = new BehaviorSubject<Params>({ perspective: 'supplier', 'sinv-q': 'R-1' });
    const queryParamMap = params.pipe(map((value) => convertToParamMap(value)));

    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { queryParamMap, snapshot: { queryParamMap: convertToParamMap({}) } },
    });
    const component = create();

    expect(component.billingPerspective()).toBe('supplier');

    component.onBillingPerspectiveTabChange('customer');
    params.next({ perspective: 'supplier', 'sinv-q': 'R-1', 'inv-q': 'typed' });
    expect(component.billingPerspective()).toBe('customer');

    params.next({ perspective: 'supplier', 'sinv-q': 'R-2' });
    expect(component.billingPerspective()).toBe('supplier');

    params.next({ perspective: 'customer', 'inv-q': 'INV-1' });
    expect(component.billingPerspective()).toBe('customer');
  });
});
