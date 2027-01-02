import { TestBed } from '@angular/core/testing';
import { PROFILE_DIRECTORY } from '@decabill/profiles-api';
import {
  AdminCatalogPricesService,
  AdminInventoryService,
  type InventoryArticle,
  InventoryFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { PROFILE_PART_STUBS } from '../../testing/profile-parts.testing';

import { InventoryArticleFormComponent } from './inventory-article-form.component';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Service stub: every method answers an empty page. */
const anyService = () =>
  new Proxy({} as Record<string, jest.Mock>, {
    get: (target, key: string) => (target[key] ??= jest.fn(() => of({ items: [], total: 0 }))),
  });

describe('InventoryArticleFormComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
  let facade: {
    mutating$: BehaviorSubject<boolean>;
    mutationError$: BehaviorSubject<string | null>;
    clearError: jest.Mock;
    mutate: jest.Mock;
  };

  function create(inputs: Record<string, unknown> = {}) {
    facade = {
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      clearError: jest.fn(),
      mutate: jest.fn(),
    };
    TestBed.configureTestingModule({
      imports: [InventoryArticleFormComponent],
      providers: [
        ...PROFILE_PART_STUBS,
        { provide: InventoryFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: AdminInventoryService, useValue: anyService() },
        { provide: offeredToken(PROFILE_DIRECTORY), useValue: anyService() },
        { provide: AdminCatalogPricesService, useValue: anyService() },
      ],
    });

    const fixture = TestBed.createComponent(InventoryArticleFormComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return fixture;
  }

  const supplierPicker = () => document.querySelector('framework-supplier-select-stub');
  const article = (supplierId: string | null) =>
    ({
      id: 'a1',
      name: 'Widget',
      unit: 'piece',
      supplierId,
      currency: 'EUR',
      prices: [],
      taxCategory: 'standard',
      isActive: true,
      serialTracking: false,
      totalQuantity: 0,
      lentQuantity: 0,
    }) as unknown as InventoryArticle;

  it('without a preset: no supplier and the supplier picker is shown', () => {
    const form = create().componentInstance;

    expect(form.supplierLocked()).toBe(false);
    expect(form.form.supplierId).toBe('');
    expect(supplierPicker()).not.toBeNull();
  });

  it('with a preset: new articles get the supplier and the picker is hidden', () => {
    const form = create({ presetSupplierId: 's1' }).componentInstance;

    expect(form.supplierLocked()).toBe(true);
    expect(supplierPicker()).toBeNull();

    form.form.name = 'Widget';
    form.submit();

    expect(facade.mutate).toHaveBeenCalledWith({
      kind: 'saveArticle',
      dto: expect.objectContaining({ name: 'Widget', supplierId: 's1' }),
    });
  });

  it('with a preset: editing an article of that supplier keeps the picker hidden', () => {
    const form = create({ presetSupplierId: 's1', article: article('s1') }).componentInstance;

    expect(form.supplierLocked()).toBe(true);
    expect(form.form.supplierId).toBe('s1');
    expect(supplierPicker()).toBeNull();
  });

  it('with a preset: editing an article of another supplier shows the picker', () => {
    const form = create({ presetSupplierId: 's1', article: article('s2') }).componentInstance;

    expect(form.supplierLocked()).toBe(false);
    expect(form.form.supplierId).toBe('s2');
    expect(supplierPicker()).not.toBeNull();
  });

  it('emits saved after its own save succeeded and closes', () => {
    const fixture = create();
    const form = fixture.componentInstance;
    const saved = jest.fn();

    form.saved.subscribe(saved);
    form.form.name = 'Widget';
    form.submit();
    facade.mutating$.next(true);
    facade.mutating$.next(false);

    expect(saved).toHaveBeenCalledTimes(1);
    expect(form.open()).toBe(false);
  });

  it('does not emit saved on a failed save or on mutations from elsewhere', () => {
    const form = create().componentInstance;
    const saved = jest.fn();

    form.saved.subscribe(saved);
    // Another form's mutation (this one never submitted).
    facade.mutating$.next(true);
    facade.mutating$.next(false);

    form.open.set(true);
    form.form.name = 'Widget';
    form.submit();
    facade.mutating$.next(true);
    facade.mutationError$.next('Nope');
    facade.mutating$.next(false);

    expect(saved).not.toHaveBeenCalled();
  });
});
