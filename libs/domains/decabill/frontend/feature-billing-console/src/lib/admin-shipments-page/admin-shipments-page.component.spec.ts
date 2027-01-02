import { TestBed } from '@angular/core/testing';
import {
  AdminShipmentsFacade,
  AdminShipmentsService,
  type Shipment,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, Subject } from 'rxjs';

import { AdminShipmentsPageComponent } from './admin-shipments-page.component';

// The delivery address lines pull in the country list (i18n-iso-countries JSON locales), not needed here.
jest.mock('../billing-country-options', () => ({
  getCountryDisplayName: (code: string) => code,
}));

const shipment = (overrides: Partial<Shipment> = {}): Shipment =>
  ({
    id: 's1',
    shipmentNumber: 'SHP-2026-00001',
    status: 'shipped',
    customerEmail: 'customer@example.com',
    items: [],
    ...overrides,
  }) as Shipment;

describe('AdminShipmentsPageComponent (embedded mode)', () => {
  let facade: Record<string, unknown>;
  let mutated$: Subject<{ kind: string; id: string | null; shipment: Shipment | null }>;
  let notify: { success: jest.Mock; error: jest.Mock };

  beforeEach(() => {
    mutated$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn() };
    facade = {
      mutated$,
      shipments$: of([]),
      total$: of(0),
      loading$: of(false),
      error$: of(null),
      summary$: of(null),
      carriers$: of([{ code: 'dhl', label: 'DHL' }]),
      mutating$: of(false),
      mutationError$: of(null),
      load: jest.fn(),
      loadSummary: jest.fn(),
      mutate: jest.fn(),
      clearError: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminShipmentsFacade, useValue: facade },
        { provide: AdminShipmentsService, useValue: {} },
        { provide: NotifyService, useValue: notify },
      ],
    });
    // The input is set through a component ref; the template is not under test here.
    TestBed.overrideTemplate(AdminShipmentsPageComponent, '');
  });

  function render(embeddedUserId: string | null): AdminShipmentsPageComponent {
    const fixture = TestBed.createComponent(AdminShipmentsPageComponent);

    fixture.componentRef.setInput('embeddedUserId', embeddedUserId);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('routed: loads all customers with the summary and the customer column', () => {
    const page = render(null);

    expect(page.embedded()).toBe(false);
    expect(facade['load']).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: undefined });
    expect(facade['loadSummary']).toHaveBeenCalledTimes(1);
    expect(page.tableColumns()).toBe(page.columns);
  });

  it('embedded: loads one customer (also with a status filter and on refresh), without summary or customer column', () => {
    const page = render('user-1');

    expect(page.embedded()).toBe(true);
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0, userId: 'user-1' }));
    expect(facade['loadSummary']).not.toHaveBeenCalled();
    expect(page.tableColumns().map((column) => column.id)).not.toContain('customer');

    page.statusDraft = 'open';
    page.applyFilters();
    TestBed.tick();
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'open', userId: 'user-1' }));

    page.onRefresh();
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'user-1' }));
    expect(facade['loadSummary']).not.toHaveBeenCalled();
  });

  it('embedded: keeps the row actions (mark delivered)', () => {
    const page = render('user-1');

    expect(page.rowMenu(shipment()).map((item) => item.id)).toContain('deliver');

    page.onRowAction(shipment(), 'deliver');
    expect(page.deliverOpen()).toBe(true);
    page.runDeliver();
    expect(facade['mutate']).toHaveBeenCalledWith({ kind: 'deliver', id: 's1' });

    mutated$.next({ kind: 'deliver', id: 's1', shipment: null });
    expect(notify.success).toHaveBeenCalledWith('The shipment was marked as delivered.');

    // Writes another component started are not reported here.
    mutated$.next({ kind: 'create', id: 's2', shipment: null });
    expect(notify.success).toHaveBeenCalledTimes(1);
  });
});
