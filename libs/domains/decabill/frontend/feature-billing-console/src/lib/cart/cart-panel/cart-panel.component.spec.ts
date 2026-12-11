import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  CartFacade,
  ServiceTypesFacade,
  ServicePlansService,
  ShopService,
  type Cart,
  type CartItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { CartPanelComponent } from './cart-panel.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

const articleLine: CartItem = {
  id: 'i1',
  kind: 'article',
  position: 0,
  promotionCode: 'SPRING',
  currency: 'EUR',
  article: {
    articleId: 'a1',
    articleNumber: 'ART-1',
    name: 'Router',
    unit: 'piece',
    quantity: 2,
    imageId: null,
    unitPriceNet: 50,
    stockStatus: 'in_stock',
    needsConfirmation: false,
  },
  dueNowNet: 100,
  recurringNet: null,
  discountNet: 10,
  promotionSummary: null,
  taxRate: 19,
  state: 'ok',
  issue: null,
};
const planLine: CartItem = {
  id: 'i2',
  kind: 'plan',
  position: 1,
  promotionCode: null,
  currency: 'EUR',
  plan: {
    planId: 'p1',
    planName: 'Server S',
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    billInAdvance: true,
    addonIds: ['x1'],
    addons: [{ id: 'x1', name: 'Backups', periodPrice: 2 }],
    requestedConfig: { provider: 'hetzner', location: 'fsn1', serverType: 'cx22' },
    addonConfigs: {},
    needsConfirmation: true,
    shipsGoods: false,
    stockStatus: 'in_stock',
  },
  dueNowNet: 12,
  recurringNet: 12,
  discountNet: 0,
  promotionSummary: null,
  taxRate: 19,
  state: 'backorder',
  issue: 'Short on capacity',
};

function cartOf(items: CartItem[], canCheckout = true): Cart {
  return {
    id: 'c1',
    revision: 3,
    count: items.length,
    deliveryAddressId: null,
    customerNote: null,
    requiresDeliveryAddress: false,
    items,
    totals: [
      {
        currency: 'EUR',
        subtotalNet: 102,
        discountNet: 10,
        taxBreakdown: [{ taxRate: 19, taxAmount: 19.38 }],
        taxTotal: 19.38,
        totalGross: 121.38,
        taxNote: null,
      },
    ],
    canCheckout,
  };
}

describe('CartPanelComponent', () => {
  let cart$: BehaviorSubject<Cart | null>;
  let updateItemResult$: Subject<{ id: string; error: string | null }>;
  let facade: Record<string, unknown>;

  function setup(cart: Cart | null) {
    cart$ = new BehaviorSubject<Cart | null>(cart);
    updateItemResult$ = new Subject();
    facade = {
      cart$,
      loading$: of(false),
      mutating$: of(false),
      lastError$: of(null),
      loadError$: of(null),
      updateItemResult$,
      updateItem: jest.fn(),
      removeItem: jest.fn(),
      empty: jest.fn(),
      close: jest.fn(),
      clearError: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [CartPanelComponent],
      providers: [
        provideRouter([]),
        { provide: CartFacade, useValue: facade },
        { provide: ServiceTypesFacade, useValue: { getProviderDetails$: () => of([]) } },
        { provide: ShopService, useValue: { getArticleImage: jest.fn() } },
        { provide: ServicePlansService, useValue: { planImageContent: jest.fn() } },
      ],
    });

    const router = TestBed.inject(Router);

    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(CartPanelComponent);

    fixture.detectChanges();

    return { fixture, router, host: fixture.nativeElement as HTMLElement };
  }

  const query = (host: HTMLElement, testId: string) =>
    host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;

  afterEach(() => jest.useRealTimers());

  it('shows the empty state without lines', () => {
    const { host } = setup(cartOf([]));

    expect(host.textContent).toContain('Your cart is empty');
    expect(query(host, 'cart-panel-footer')).toBeNull();
    expect(host.querySelector('fpc-side-panel')?.getAttribute('role')).toBe('complementary');
  });

  it('lists article and plan lines with prices, discount code, states and configuration', () => {
    const { host } = setup(cartOf([articleLine, planLine]));
    const lines = host.querySelectorAll('[data-testid="cart-line"]');

    expect(lines).toHaveLength(2);
    expect(lines[0]?.textContent).toContain('Router');
    expect(lines[0]?.textContent).toContain('ART-1');
    expect(lines[0]?.querySelector('[data-testid="cart-line-discount"]')?.textContent).toContain('SPRING');
    expect(lines[1]?.textContent).toContain('Server S');
    expect(lines[1]?.textContent).toContain('fsn1');
    expect(lines[1]?.textContent).toContain('cx22');
    expect(lines[1]?.textContent).toContain('Backups');
    expect(lines[1]?.textContent).toContain('Backorder');
    expect(lines[1]?.textContent).toContain('Needs confirmation');
    expect(lines[1]?.textContent).toContain('Short on capacity');
    expect(lines[1]?.textContent).toContain('Monthly');
    expect(lines[1]?.querySelector('[data-testid="cart-line-edit"]')).not.toBeNull();
    expect(lines[0]?.querySelector('[data-testid="cart-line-edit"]')).toBeNull();
    expect(query(host, 'cart-panel-footer')?.textContent).toContain('Subtotal (net)');
  });

  it('saves a changed quantity after a pause, and only valid ones', () => {
    jest.useFakeTimers();
    const { fixture, host } = setup(cartOf([articleLine]));
    const input = host.querySelector('[data-testid="cart-line-quantity"] input') as HTMLInputElement;

    input.value = '2.5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    jest.advanceTimersByTime(600);
    expect(facade['updateItem']).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Enter whole units.');

    input.value = '4';
    input.dispatchEvent(new Event('input'));
    jest.advanceTimersByTime(600);
    expect(facade['updateItem']).toHaveBeenCalledWith('i1', { quantity: 4 });
  });

  it('removes lines, edits plans on the Orders page and goes to the checkout', () => {
    const { host, router } = setup(cartOf([articleLine, planLine]));

    (host.querySelector('[data-testid="cart-line-remove"] button') as HTMLButtonElement).click();
    expect(facade['removeItem']).toHaveBeenCalledWith('i1');

    (host.querySelector('[data-testid="cart-line-edit"] button') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/orders/subscriptions'], { queryParams: { editCartItem: 'i2' } });

    (host.querySelector('[data-testid="cart-checkout"] button') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/orders/checkout']);
    expect(facade['close']).toHaveBeenCalled();
  });

  it('blocks the checkout while a line cannot be ordered', () => {
    const { host, router } = setup(cartOf([{ ...articleLine, state: 'unavailable' }], false));
    const button = host.querySelector('[data-testid="cart-checkout"] button') as HTMLButtonElement;

    expect(button.disabled).toBe(true);
    button.click();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('empties the cart only after the confirmation', () => {
    const { fixture, host } = setup(cartOf([articleLine, planLine]));

    (host.querySelector('[data-testid="cart-empty"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(facade['empty']).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Empty the cart?');

    const confirm = [...document.querySelectorAll('fpc-confirm-dialog fpc-button button')].find((button) =>
      button.textContent?.includes('Empty cart'),
    ) as HTMLButtonElement;

    confirm.click();
    expect(facade['empty']).toHaveBeenCalledTimes(1);
  });

  it('empty cart: Place order closes the sidebar and opens the order type chooser', () => {
    const { host, router } = setup(cartOf([]));

    (host.querySelector('[data-testid="cart-place-order"] button') as HTMLButtonElement).click();

    expect(facade['close']).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/orders/subscriptions'], { queryParams: { order: 'choose' } });
  });

  it('offers Place order only for an empty cart', () => {
    const { host } = setup(cartOf([articleLine]));

    expect(host.querySelector('[data-testid="cart-place-order"]')).toBeNull();
  });

  it('offers no empty action for an empty cart', () => {
    const { host } = setup(cartOf([]));

    expect(host.querySelector('[data-testid="cart-empty"]')).toBeNull();
  });

  it('closes on Escape and with the close button', () => {
    const { host } = setup(cartOf([]));

    host.querySelector('fpc-side-panel')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (host.querySelector('[data-testid="cart-panel-close"] button') as HTMLButtonElement).click();
    expect(facade['close']).toHaveBeenCalledTimes(2);
  });
});
