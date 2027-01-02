import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OWN_CUSTOMER, REFERENCE_REGISTRY } from '@decabill/profiles-api';
import {
  applyCartPromotionCodeFailure,
  applyCartPromotionCodeSuccess,
  CartFacade,
  ServicePlansFacade,
  ShopFacade,
  type Cart,
  type CartItem,
  type CheckoutComponentResult,
  type CheckoutResponse,
  type DeliveryAddress,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import type { Action } from '@ngrx/store';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { PROFILE_PART_STUBS } from '../testing/profile-parts.testing';

import { CheckoutPageComponent } from './checkout-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Facade stub: unknown members are spies / streams emitting nothing special. */
function stub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key) => {
      if (typeof key !== 'string' || key === 'then') return undefined;

      if (!(key in target)) {
        const fn = jest.fn(() => of(null));

        Object.assign(fn, {
          subscribe: (...args: unknown[]) => (of(null).subscribe as (...a: unknown[]) => unknown)(...args),
          pipe: (...ops: unknown[]) => (of(null).pipe as (...o: unknown[]) => unknown)(...ops),
        });
        target[key] = fn;
      }

      return target[key];
    },
  });
}

const planLine: CartItem = {
  id: 'i1',
  kind: 'plan',
  position: 0,
  promotionCode: 'OLD',
  currency: 'EUR',
  plan: {
    planId: 'p1',
    planName: 'Server S',
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    billInAdvance: true,
    addonIds: [],
    addons: [],
    requestedConfig: {},
    addonConfigs: {},
    needsConfirmation: false,
    shipsGoods: true,
    stockStatus: 'in_stock',
  },
  dueNowNet: 12,
  recurringNet: 12,
  discountNet: 2,
  promotionSummary: null,
  taxRate: 19,
  state: 'ok',
  issue: null,
};
const cart: Cart = {
  id: 'c1',
  revision: 7,
  count: 1,
  deliveryAddressId: null,
  customerNote: null,
  requiresDeliveryAddress: true,
  items: [planLine],
  totals: [
    {
      currency: 'EUR',
      subtotalNet: 10,
      discountNet: 2,
      taxBreakdown: [{ taxRate: 19, taxAmount: 1.9 }],
      taxTotal: 1.9,
      totalGross: 11.9,
      taxNote: null,
    },
  ],
  canCheckout: true,
};
const address = {
  id: 'd1',
  label: 'Office',
  recipientName: 'Jane',
  addressLine1: 'Main 1',
  postalCode: '10115',
  city: 'Berlin',
  country: 'DE',
  isDefault: true,
} as DeliveryAddress;

describe('CheckoutPageComponent', () => {
  let cart$: BehaviorSubject<Cart | null>;
  let checkoutResult$: BehaviorSubject<CheckoutResponse | null>;
  let promotionApplied$: Subject<Action>;
  let cartFacade: Record<string, unknown>;

  function setup(current: Cart | null = cart) {
    cart$ = new BehaviorSubject<Cart | null>(current);
    checkoutResult$ = new BehaviorSubject<CheckoutResponse | null>(null);
    promotionApplied$ = new Subject();
    cartFacade = {
      cart$,
      loading$: of(false),
      loadError$: of(null),
      mutating$: of(false),
      lastError$: of(null),
      applyingCode$: of(false),
      checkingOut$: of(false),
      checkoutResult$,
      checkoutError$: of(null),
      checkoutConflict$: of(false),
      promotionApplied$,
      checkoutCompleted$: new Subject(),
      clearCheckoutResult: jest.fn(),
      clearPromotionResult: jest.fn(),
      setPageActive: jest.fn(),
      updateCart: jest.fn(),
      applyCode: jest.fn(),
      removeCode: jest.fn(),
      checkout: jest.fn(),
      open: jest.fn(),
      removeItem: jest.fn(),
      updateItem: jest.fn(),
      updateItemResult$: new Subject(),
    };

    TestBed.configureTestingModule({
      imports: [CheckoutPageComponent],
      providers: [
        ...PROFILE_PART_STUBS,
        provideRouter([]),
        { provide: CartFacade, useValue: cartFacade },
        { provide: offeredToken(REFERENCE_REGISTRY), useValue: { list: () => of({ items: [], total: 0 }) } },
        {
          provide: ShopFacade,
          useValue: stub({
            deliveryAddresses$: of([address]),
            deliveryAddressesComplete$: of(true),
            deliveryAddressMutated$: new Subject(),
          }),
        },
        {
          provide: ServicePlansFacade,
          useValue: stub({
            getActiveServicePlans$: () =>
              of([
                {
                  id: 'p1',
                  name: 'Server S',
                  withdrawalPolicy: { periodDays: 14, allowedAfterProvisioning: true },
                },
              ]),
          }),
        },
        { provide: offeredToken(OWN_CUSTOMER), useValue: { profile$: of(null), isComplete$: of(true) } },
        {
          provide: ENVIRONMENT,
          useValue: {
            cookieConsent: { urls: { terms: 'https://example.com/terms', privacyPolicy: '/privacy' } },
          },
        },
      ],
    });

    const router = TestBed.inject(Router);

    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(CheckoutPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, host: fixture.nativeElement as HTMLElement, router };
  }

  const query = (host: HTMLElement, testId: string) =>
    host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;

  it('keeps the full cart current while shown', () => {
    const { fixture } = setup();

    expect(cartFacade['setPageActive']).toHaveBeenCalledWith(true);
    fixture.destroy();
    expect(cartFacade['setPageActive']).toHaveBeenCalledWith(false);
  });

  it('shows lines, the default delivery address and the totals', () => {
    const { host, component } = setup();

    expect(query(host, 'checkout-items')?.textContent).toContain('Server S');
    expect(query(host, 'checkout-delivery-address')).not.toBeNull();
    expect(component.deliveryAddressId()).toBe('d1');
    expect(host.textContent).toContain('Subtotal (net)');
  });

  it('shows the plan terms in the plan line, collapsed until opened', () => {
    const { fixture, host } = setup();
    const terms = query(host, 'checkout-line-terms');
    const toggle = host.querySelector('[data-testid="checkout-line-terms-toggle"] button') as HTMLButtonElement;

    expect(terms).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(terms?.textContent).not.toContain('Statutory withdrawal');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(query(host, 'checkout-line-terms')?.textContent).toContain('Statutory withdrawal');
    expect(host.querySelector('[data-testid="checkout-terms"]')).toBeNull();
  });

  it('edits the lines right on the page: remove, plan wizard and article quantities', () => {
    jest.useFakeTimers();
    const articleLine: CartItem = {
      ...planLine,
      id: 'a1',
      kind: 'article',
      plan: undefined,
      article: {
        articleId: 'art1',
        articleNumber: 'ART-1',
        name: 'Router',
        unit: 'piece',
        quantity: 1,
        imageId: null,
        unitPriceNet: 10,
        stockStatus: 'in_stock',
        needsConfirmation: false,
      },
      recurringNet: null,
    };
    const { host, fixture } = setup({ ...cart, items: [planLine, articleLine], count: 2 });
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    expect(host.querySelector('[data-testid="checkout-edit-cart"]')).toBeNull();
    expect(host.querySelectorAll('[data-testid="checkout-line-edit"]')).toHaveLength(1);

    (host.querySelector('[data-testid="checkout-line-edit"] button') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/orders/subscriptions'], { queryParams: { editCartItem: 'i1' } });

    (host.querySelectorAll('[data-testid="checkout-line-remove"] button')[1] as HTMLButtonElement).click();
    expect(cartFacade['removeItem']).toHaveBeenCalledWith('a1');

    const input = host.querySelector('[data-testid="checkout-line-quantity"] input') as HTMLInputElement;

    input.value = '3';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    jest.advanceTimersByTime(600);
    expect(cartFacade['updateItem']).toHaveBeenCalledWith('a1', { quantity: 3 });
    jest.useRealTimers();
  });

  it('places the order only after the legal acceptance, with the seen revision', () => {
    const { fixture, host, component } = setup();
    const button = () => host.querySelector('[data-testid="checkout-place-order"] button') as HTMLButtonElement;

    expect(button().disabled).toBe(true);
    component.acceptLegal.set(true);
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    button().click();
    expect(cartFacade['checkout']).toHaveBeenCalledWith({
      revision: 7,
      acceptLegal: true,
      termsUrl: 'https://example.com/terms',
      privacyUrl: undefined,
    });
  });

  it('saves a changed delivery address and note on the cart', () => {
    const { component } = setup();

    component.onDeliveryAddressChange('d1');
    component.customerNote.set(' Gate 2 ');
    component.saveCustomerNote();

    expect(cartFacade['updateCart']).toHaveBeenCalledWith({ deliveryAddressId: 'd1' });
    expect(cartFacade['updateCart']).toHaveBeenCalledWith({ customerNote: 'Gate 2' });
  });

  it('saves changed references on the cart (only when changed)', () => {
    const { component } = setup();

    component.saveCustomerReferences();
    expect(cartFacade['updateCart']).not.toHaveBeenCalledWith(
      expect.objectContaining({ customerReferences: expect.anything() }),
    );

    component.customerReferences.update((form) => ({ ...form, orderReference: ' PO-9 ' }));
    component.saveCustomerReferences();

    expect(cartFacade['updateCart']).toHaveBeenCalledWith({
      customerReferences: expect.objectContaining({ orderReference: 'PO-9' }),
    });
    expect(component.orderReferenceRequired()).toBe(false);
    expect(component.customerReferencesValid()).toBe(true);
  });

  it('asks which code to keep when lines carry another code', () => {
    const { component } = setup();

    component.promotionCode.set('NEW');
    component.applyCode();
    expect(cartFacade['applyCode']).toHaveBeenCalledWith('NEW');

    promotionApplied$.next(
      applyCartPromotionCodeSuccess({
        result: {
          applied: false,
          code: 'NEW',
          appliedItemIds: [],
          conflicts: [{ itemId: 'i1', currentCode: 'OLD' }],
          limitedItemIds: [],
          cart,
        },
      }),
    );
    expect(component.promotionConflictModalOpen()).toBe(true);
    expect(component.conflictLineTitle({ itemId: 'i1', currentCode: 'OLD' })).toBe('Server S');

    component.resolveConflicts('replace');
    expect(cartFacade['applyCode']).toHaveBeenCalledWith('NEW', 'replace');
  });

  it('shows one generic message for a rejected code and an info when the usage limit does not cover every line', () => {
    const { component } = setup();

    promotionApplied$.next(applyCartPromotionCodeFailure({ error: 'Code SECRET expired' }));
    expect(component.promotionMessage()).toEqual({ variant: 'danger', text: 'This code cannot be applied.' });

    promotionApplied$.next(
      applyCartPromotionCodeSuccess({
        result: { applied: true, code: 'NEW', appliedItemIds: ['i1'], conflicts: [], limitedItemIds: ['i2'], cart },
      }),
    );
    expect(component.promotionMessage()?.variant).toBe('info');
  });

  it('shows the result per component and offers the cart for lines that failed', () => {
    const { fixture, host, component } = setup();
    const placed: CheckoutComponentResult = {
      kind: 'article_order',
      status: 'placed',
      cartItemIds: [],
      articleOrderId: 'o1',
      articleOrderNumber: 'ORD-2026-1',
      subscriptionId: null,
      subscriptionNumber: null,
      promotionCode: null,
      promotionLost: true,
      error: null,
    };

    checkoutResult$.next({
      checkoutId: 'k1',
      cart: { ...cart, items: [], count: 0 },
      components: [
        placed,
        {
          kind: 'subscription',
          status: 'failed',
          cartItemIds: ['i1'],
          articleOrderId: null,
          articleOrderNumber: null,
          subscriptionId: null,
          subscriptionNumber: null,
          promotionCode: null,
          promotionLost: false,
          error: 'Plan is no longer available',
        },
      ],
    });
    fixture.detectChanges();

    const rows = host.querySelectorAll('[data-testid="checkout-result-component"]');

    expect(rows[0]?.textContent).toContain('Placed');
    expect(rows[0]?.textContent).toContain('ORD-2026-1');
    expect(rows[0]?.querySelector('[data-testid="checkout-result-link"] button')?.getAttribute('aria-label')).toBe(
      'Show in Goods',
    );
    expect(rows[1]?.querySelector('[data-testid="checkout-result-link"]')).toBeNull();
    expect(rows[0]?.querySelector('[data-testid="checkout-result-promotion-lost"]')).not.toBeNull();
    expect(rows[1]?.textContent).toContain('Not placed');
    expect(rows[1]?.textContent).toContain('Plan is no longer available');
    expect(component.componentLink(placed)).toEqual(
      expect.objectContaining({ path: '/orders/articles', queryParams: { 'ao-q': 'ORD-2026-1' } }),
    );

    (host.querySelector('[data-testid="checkout-back-to-cart"] button') as HTMLButtonElement).click();
    // The failed lines stay in the cart: back to the checkout of them (the sidebar never shows on this page).
    expect(cartFacade['clearCheckoutResult']).toHaveBeenCalled();
    expect(cartFacade['open']).not.toHaveBeenCalled();
  });

  it('shows the empty state with links to the order pages', () => {
    const { host } = setup({ ...cart, items: [], count: 0, totals: [], canCheckout: false });

    expect(query(host, 'checkout-empty')?.textContent).toContain('Your cart is empty');
  });
});
