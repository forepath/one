import { HttpErrorResponse } from '@angular/common/http';
import type { Store } from '@ngrx/store';
import { firstValueFrom, of, throwError, toArray } from 'rxjs';

import type { CartService } from '../../services/cart.service';
import type { Cart } from '../../types/cart.types';

import {
  addCartItem,
  addCartItemFailure,
  addCartItemSuccess,
  cartSocketUpdated,
  checkoutCart,
  checkoutCartFailure,
  checkoutCartSuccess,
  connectCart,
  loadCart,
  loadCartSummary,
  loadCartSummarySuccess,
  setCartPageActive,
  setCartPanelOpen,
  updateCartItem,
  updateCartItemSuccess,
} from './cart.actions';
import {
  addCartItem$,
  cartSocketUpdated$,
  checkoutCart$,
  loadCartOnConnect$,
  loadCartWhenPageShown$,
  loadCartWhenPanelOpens$,
  persistCartPanel$,
  reloadCartAfterCheckoutConflict$,
  reloadStaleCart$,
  updateCartItem$,
} from './cart.effects';
import { CART_PANEL_STORAGE_KEY, createInitialCartState, type CartState } from './cart.reducer';

const cart = {
  id: 'c1',
  revision: 3,
  count: 1,
  deliveryAddressId: null,
  customerNote: null,
  requiresDeliveryAddress: false,
  items: [],
  totals: [],
  canCheckout: true,
} as Cart;

function storeOf(overrides: Partial<CartState> = {}): Store {
  const state = { ...createInitialCartState(), ...overrides };

  return {
    select: (selector: (root: unknown) => unknown) => of(selector({ cart: state })),
  } as unknown as Store;
}

function serviceMock(): jest.Mocked<Pick<CartService, 'addItem' | 'updateItem' | 'checkout'>> {
  return { addItem: jest.fn(), updateItem: jest.fn(), checkout: jest.fn() };
}

describe('cart effects', () => {
  afterEach(() => localStorage.clear());

  it('adds a line and maps API errors', async () => {
    const service = serviceMock();

    service.addItem.mockReturnValueOnce(of(cart));
    service.addItem.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Configuration is invalid' } })),
    );

    const results = await firstValueFrom(
      addCartItem$(
        of(
          addCartItem({ dto: { kind: 'article', articleId: 'a1', quantity: 1 } }),
          addCartItem({ dto: { kind: 'plan', planId: 'p1' } }),
        ),
        service as unknown as CartService,
      ).pipe(toArray()),
    );

    expect(results).toEqual([addCartItemSuccess({ cart }), addCartItemFailure({ error: 'Configuration is invalid' })]);
  });

  it('updates a line with its id', async () => {
    const service = serviceMock();

    service.updateItem.mockReturnValue(of(cart));

    const result = await firstValueFrom(
      updateCartItem$(of(updateCartItem({ id: 'i1', dto: { quantity: 2 } })), service as unknown as CartService),
    );

    expect(service.updateItem).toHaveBeenCalledWith('i1', { quantity: 2 });
    expect(result).toEqual(updateCartItemSuccess({ id: 'i1', cart }));
  });

  it('checks out and flags a revision conflict', async () => {
    const service = serviceMock();
    const response = { checkoutId: 'k1', components: [], cart };

    service.checkout.mockReturnValueOnce(of(response));
    service.checkout.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'The cart changed' } })),
    );

    const results = await firstValueFrom(
      checkoutCart$(
        of(
          checkoutCart({ dto: { revision: 3, acceptLegal: true } }),
          checkoutCart({ dto: { revision: 3, acceptLegal: true } }),
        ),
        service as unknown as CartService,
      ).pipe(toArray()),
    );

    expect(results).toEqual([
      checkoutCartSuccess({ result: response }),
      checkoutCartFailure({ error: 'The cart changed', conflict: true }),
    ]);
  });

  it('reloads the cart after a conflict only', async () => {
    const results = await firstValueFrom(
      reloadCartAfterCheckoutConflict$(
        of(checkoutCartFailure({ error: 'x', conflict: false }), checkoutCartFailure({ error: 'y', conflict: true })),
      ).pipe(toArray()),
    );

    expect(results).toEqual([loadCart()]);
  });

  it('loads the counter on connect, the full cart when the sidebar is open', async () => {
    expect(await firstValueFrom(loadCartOnConnect$(of(connectCart()), storeOf()))).toEqual(loadCartSummary());
    expect(await firstValueFrom(loadCartOnConnect$(of(connectCart()), storeOf({ panelOpen: true })))).toEqual(
      loadCart(),
    );
  });

  it('follows newer pushed revisions only', async () => {
    const pushes = of(cartSocketUpdated({ revision: 3, count: 1 }), cartSocketUpdated({ revision: 4, count: 2 }));

    expect(await firstValueFrom(cartSocketUpdated$(pushes, storeOf({ revision: 3 })).pipe(toArray()))).toEqual([
      loadCartSummary(),
    ]);
    expect(
      await firstValueFrom(cartSocketUpdated$(pushes, storeOf({ revision: 3, pageActive: true })).pipe(toArray())),
    ).toEqual([loadCart()]);
  });

  it('reloads a shown cart that is older than the counter', async () => {
    const summary = loadCartSummarySuccess({ summary: { revision: 5, count: 2 } });

    expect(
      await firstValueFrom(reloadStaleCart$(of(summary), storeOf({ panelOpen: true, cart })).pipe(toArray())),
    ).toEqual([loadCart()]);
    expect(await firstValueFrom(reloadStaleCart$(of(summary), storeOf({ cart })).pipe(toArray()))).toEqual([]);
  });

  it('loads the cart when the sidebar opens or the checkout page is shown', async () => {
    expect(
      await firstValueFrom(
        loadCartWhenPanelOpens$(of(setCartPanelOpen({ open: true })), storeOf({ panelOpen: true })).pipe(toArray()),
      ),
    ).toEqual([loadCart()]);
    expect(
      await firstValueFrom(
        loadCartWhenPageShown$(of(setCartPageActive({ active: true }), setCartPageActive({ active: false }))).pipe(
          toArray(),
        ),
      ),
    ).toEqual([loadCart()]);
  });

  it('persists the sidebar state', async () => {
    await firstValueFrom(
      persistCartPanel$(of(setCartPanelOpen({ open: true })), storeOf({ panelOpen: true })).pipe(toArray()),
    );

    expect(localStorage.getItem(CART_PANEL_STORAGE_KEY)).toBe('true');
  });
});
