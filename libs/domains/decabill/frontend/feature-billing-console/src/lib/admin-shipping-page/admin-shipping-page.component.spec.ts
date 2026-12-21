import { TestBed } from '@angular/core/testing';
import {
  AdminCatalogPricesService,
  AdminShippingZonesFacade,
  type AdminShippingZoneMutationResult,
  type ShippingZone,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, Subject } from 'rxjs';

import {
  AdminShippingPageComponent,
  shippingCountryOptions,
  shippingZoneActivePayload,
  shippingZoneForm,
  shippingZoneFormError,
  shippingZonePayload,
} from './admin-shipping-page.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [
    { code: 'AT', name: 'Austria' },
    { code: 'CH', name: 'Switzerland' },
    { code: 'DE', name: 'Germany' },
  ],
  getCountryDisplayName: (code: string) => code,
}));

const zone = (overrides: Partial<ShippingZone> = {}): ShippingZone => ({
  id: 'z1',
  name: 'DACH',
  countries: ['DE', 'AT'],
  currency: 'EUR',
  freeFromNet: 100,
  freeFromPrices: [{ currency: 'CHF', amount: 95 }],
  isActive: true,
  position: 0,
  rates: [
    { id: 'r1', maxWeightKg: 2, priceNet: 4.9, prices: [{ currency: 'CHF', amount: 5.5 }] },
    { id: 'r2', maxWeightKg: null, priceNet: 9.9, prices: [] },
  ],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

describe('AdminShippingPageComponent', () => {
  const originalMatchMedia = window.matchMedia;

  beforeAll(() => {
    // jsdom has no matchMedia (the summary bar watches the viewport).
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as unknown as typeof window.matchMedia;
  });

  afterAll(() => {
    window.matchMedia = originalMatchMedia;
  });

  let zones$: BehaviorSubject<ShippingZone[]>;
  let mutated$: Subject<AdminShippingZoneMutationResult>;
  let notify: { success: jest.Mock; error: jest.Mock };
  let facade: Record<string, unknown> & {
    load: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(() => {
    zones$ = new BehaviorSubject<ShippingZone[]>([
      zone(),
      zone({ id: 'z2', name: 'World', countries: ['CH'], currency: 'CHF', freeFromNet: null, isActive: false }),
    ]);
    mutated$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn() };
    facade = {
      zones$,
      loading$: of(false),
      saving$: of(false),
      error$: of(null),
      saveError$: of(null),
      mutated$,
      load: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminShippingZonesFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: AdminCatalogPricesService, useValue: { preview: jest.fn(() => of(null)) } },
      ],
    });
  });

  function create(): AdminShippingPageComponent {
    const component = TestBed.runInInjectionContext(() => new AdminShippingPageComponent());

    component.ngOnInit();

    return component;
  }

  it('loads the zones and renders one row per zone with the summary counts', () => {
    const fixture = TestBed.createComponent(AdminShippingPageComponent);

    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(facade.load).toHaveBeenCalled();
    expect(text).toContain('DACH');
    expect(text).toContain('World');

    const component = fixture.componentInstance;

    expect(component.zones()).toHaveLength(2);
    expect(component.activeZones()).toHaveLength(1);
    expect(component.countriesCovered()).toBe(2);
    expect(component.freeFromLabel(zone({ freeFromNet: null }))).toBe('–');
  });

  it('offers Edit, Activate / Deactivate and Delete in the row menu, no raw id column', () => {
    const component = create();

    expect(component.columns.map((column) => column.id)).toEqual([
      'status',
      'name',
      'countries',
      'currency',
      'freeFrom',
      'rates',
    ]);
    expect(component.rowMenu(zone()).map((item) => item.id)).toEqual(['edit', 'deactivate', 'delete', 'copy-id']);
    expect(component.rowMenu(zone({ isActive: false })).map((item) => item.id)).toContain('activate');
  });

  it('filters zones by name or country code', () => {
    const component = create();

    component.searchQuery.set('at');
    expect(component.filteredZones().map((item) => item.id)).toEqual(['z1']);
    component.searchQuery.set('world');
    expect(component.filteredZones().map((item) => item.id)).toEqual(['z2']);
  });

  it('creates a zone (POST payload with numbers, empty weight = null) and closes the modal on success', () => {
    const component = create();

    component.openCreateModal();
    expect(component.modalOpen()).toBe(true);

    component.form.name = ' EU ';
    component.onCountriesChange(['CH']);
    component.form.freeFromNet = '';
    component.form.rates[0].maxWeightKg = '5';
    component.form.rates[0].priceNet = '4,90';
    component.addRate();
    component.form.rates[1].priceNet = '12';
    component.submit();

    expect(component.validationError()).toBeNull();
    expect(facade.create).toHaveBeenCalledWith({
      name: 'EU',
      countries: ['CH'],
      currency: 'EUR',
      freeFromNet: null,
      freeFromPrices: [],
      isActive: true,
      position: 0,
      rates: [
        { maxWeightKg: 5, priceNet: 4.9, prices: [] },
        { maxWeightKg: null, priceNet: 12, prices: [] },
      ],
    });

    mutated$.next({ kind: 'create', ok: true });
    expect(component.modalOpen()).toBe(false);
  });

  it('updates a zone with PUT keeping rate ids and their currency prices, and shows server errors', () => {
    const component = create();

    component.openEditModal(zone());
    // Currency amounts are part of the form (always shown), the threshold's too.
    expect(component.form.freeFromPrices).toEqual([expect.objectContaining({ currency: 'CHF' })]);
    component.form.rates[0].priceNet = '5.5';
    component.submit();

    expect(facade.update).toHaveBeenCalledWith('z1', {
      name: 'DACH',
      countries: ['DE', 'AT'],
      currency: 'EUR',
      freeFromNet: 100,
      freeFromPrices: [{ currency: 'CHF', amount: 95 }],
      isActive: true,
      position: 0,
      rates: [
        { id: 'r1', maxWeightKg: 2, priceNet: 5.5, prices: [{ currency: 'CHF', amount: 5.5 }] },
        { id: 'r2', maxWeightKg: null, priceNet: 9.9, prices: [] },
      ],
    });

    mutated$.next({ kind: 'update', ok: false, error: 'Already in another shipping zone: DE, AT' });
    expect(component.modalOpen()).toBe(true);
    expect(component.mutationError()).toBe('Already in another shipping zone: DE, AT');
  });

  it('blocks submit on client-side validation errors', () => {
    const component = create();

    component.openCreateModal();
    component.form.name = 'EU';
    component.submit();
    expect(component.validationError()).toContain('country');

    component.onCountriesChange(['DE']);
    component.form.rates[0].priceNet = '1';
    component.addRate();
    component.form.rates[1].priceNet = '2';
    component.submit();
    expect(component.validationError()).toContain('any weight');

    component.form.rates[0].maxWeightKg = '2';
    component.form.rates[1].maxWeightKg = '2';
    component.submit();
    expect(component.validationError()).toContain('once');
    expect(facade.create).not.toHaveBeenCalled();
  });

  it('toggles the active state with the whole zone (rate prices omitted = kept) and deletes after confirm', () => {
    const component = create();

    component.onRowAction(zone(), 'deactivate');
    expect(facade.update).toHaveBeenCalledWith('z1', {
      name: 'DACH',
      countries: ['DE', 'AT'],
      currency: 'EUR',
      freeFromNet: 100,
      isActive: false,
      position: 0,
      rates: [
        { id: 'r1', maxWeightKg: 2, priceNet: 4.9 },
        { id: 'r2', maxWeightKg: null, priceNet: 9.9 },
      ],
    });
    mutated$.next({ kind: 'update', ok: true });
    expect(notify.success).toHaveBeenLastCalledWith('The shipping zone DACH was deactivated.');

    component.onRowAction(zone(), 'activate');
    mutated$.next({ kind: 'update', ok: false, error: 'Countries overlap' });
    expect(notify.error).toHaveBeenCalledWith('Countries overlap');

    component.onRowAction(zone(), 'delete');
    expect(component.deleteOpen()).toBe(true);
    component.confirmDelete();
    expect(facade.delete).toHaveBeenCalledWith('z1');
    mutated$.next({ kind: 'delete', ok: true });
    expect(component.deleteOpen()).toBe(false);
    expect(notify.success).toHaveBeenLastCalledWith('The shipping zone DACH was deleted.');
  });
});

describe('shipping zone form helpers', () => {
  it('sends EUR as an explicit price when the zone currency is not EUR', () => {
    const form = shippingZoneForm(
      zone({
        currency: 'CHF',
        rates: [
          {
            id: 'r1',
            maxWeightKg: null,
            priceNet: 8,
            prices: [
              { currency: 'EUR', amount: 7.5 },
              { currency: 'CHF', amount: 9 },
            ],
          },
        ],
      }),
    );

    expect(shippingZoneFormError(form)).toBeNull();
    expect(shippingZonePayload(form).rates).toEqual([
      { id: 'r1', maxWeightKg: null, priceNet: 8, prices: [{ currency: 'EUR', amount: 7.5 }] },
    ]);
    expect(shippingZoneActivePayload(zone(), true).isActive).toBe(true);
  });

  it('names the zone of countries that belong to another zone', () => {
    const options = shippingCountryOptions(
      [
        { code: 'AT', name: 'Austria' },
        { code: 'FR', name: 'France' },
      ],
      [zone(), zone({ id: 'z2', name: 'Other', countries: ['FR'] })],
      'z1',
    );

    expect(options).toEqual([
      { value: 'AT', label: 'Austria', hint: 'AT' },
      { value: 'FR', label: 'France', hint: 'In Other' },
    ]);
  });
});
