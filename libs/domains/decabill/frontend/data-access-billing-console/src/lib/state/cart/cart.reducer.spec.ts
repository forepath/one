import type { Cart } from '../../types/cart.types';

import {
  addCartItem,
  addCartItemFailure,
  addCartItemSuccess,
  applyCartPromotionCode,
  applyCartPromotionCodeSuccess,
  checkoutCart,
  checkoutCartFailure,
  checkoutCartSuccess,
  clearCheckoutResult,
  disconnectCart,
  loadCartSuccess,
  loadCartSummarySuccess,
  setCartPanelOpen,
  toggleCartPanel,
  updateCartItem,
  updateCartItemSuccess,
} from './cart.actions';
import { CART_PANEL_STORAGE_KEY, cartReducer, createInitialCartState, initialCartState } from './cart.reducer';
import { selectCartMutating, selectCartStale } from './cart.selectors';

function cart(overrides: Partial<Cart> = {}): Cart {
  return {
    id: 'c1',
    revision: 3,
    count: 2,
    deliveryAddressId: null,
    customerNote: null,
    requiresDeliveryAddress: false,
    items: [],
    totals: [],
    canCheckout: true,
    ...overrides,
  };
}

describe('cartReducer', () => {
  afterEach(() => localStorage.clear());

  it('restores the sidebar state from localStorage', () => {
    localStorage.setItem(CART_PANEL_STORAGE_KEY, 'true');

    expect(createInitialCartState().panelOpen).toBe(true);
  });

  it('takes revision and count from the cart and the summary', () => {
    let state = cartReducer(initialCartState, loadCartSuccess({ cart: cart() }));

    expect(state).toEqual(expect.objectContaining({ revision: 3, count: 2, loaded: true }));
    state = cartReducer(state, loadCartSummarySuccess({ summary: { revision: 5, count: 4 } }));
    expect(state).toEqual(expect.objectContaining({ revision: 5, count: 4 }));
    expect(selectCartStale.projector(state)).toBe(true);
  });

  it('counts changes in flight and keeps the last error', () => {
    let state = cartReducer(initialCartState, addCartItem({ dto: { kind: 'article', articleId: 'a1', quantity: 1 } }));

    state = cartReducer(state, updateCartItem({ id: 'i1', dto: { quantity: 2 } }));
    expect(state.pendingMutations).toBe(2);
    state = cartReducer(state, addCartItemSuccess({ cart: cart({ revision: 4 }) }));
    expect(selectCartMutating.projector(state)).toBe(true);
    state = cartReducer(state, updateCartItemSuccess({ id: 'i1', cart: cart({ revision: 5 }) }));
    expect(selectCartMutating.projector(state)).toBe(false);
    expect(state.revision).toBe(5);
    state = cartReducer(state, addCartItemFailure({ error: 'Plan is not available' }));
    expect(state).toEqual(expect.objectContaining({ pendingMutations: 0, lastError: 'Plan is not available' }));
  });

  it('keeps the promotion result with its conflicts', () => {
    let state = cartReducer(initialCartState, applyCartPromotionCode({ dto: { code: 'NEW' } }));

    expect(state.applyingCode).toBe(true);
    state = cartReducer(
      state,
      applyCartPromotionCodeSuccess({
        result: {
          applied: false,
          code: 'NEW',
          appliedItemIds: [],
          conflicts: [{ itemId: 'i1', currentCode: 'OLD' }],
          limitedItemIds: [],
          cart: cart({ revision: 3 }),
        },
      }),
    );
    expect(state.applyingCode).toBe(false);
    expect(state.promotionResult?.conflicts).toEqual([{ itemId: 'i1', currentCode: 'OLD' }]);
  });

  it('tracks the checkout and a revision conflict', () => {
    let state = cartReducer(initialCartState, checkoutCart({ dto: { revision: 3, acceptLegal: true } }));

    expect(state.checkingOut).toBe(true);
    state = cartReducer(state, checkoutCartFailure({ error: 'Cart changed', conflict: true }));
    expect(state).toEqual(expect.objectContaining({ checkingOut: false, checkoutConflict: true }));
    state = cartReducer(
      state,
      checkoutCartSuccess({ result: { checkoutId: 'k1', components: [], cart: cart({ count: 0, revision: 9 }) } }),
    );
    expect(state.checkoutResult?.checkoutId).toBe('k1');
    expect(state.count).toBe(0);
    state = cartReducer(state, clearCheckoutResult());
    expect(state).toEqual(expect.objectContaining({ checkoutResult: null, checkoutConflict: false }));
  });

  it('toggles the sidebar and keeps it when signing out', () => {
    let state = cartReducer(initialCartState, setCartPanelOpen({ open: true }));

    state = cartReducer(state, loadCartSuccess({ cart: cart() }));
    state = cartReducer(state, disconnectCart());
    expect(state).toEqual(expect.objectContaining({ panelOpen: true, cart: null, count: 0 }));
    expect(cartReducer(state, toggleCartPanel()).panelOpen).toBe(false);
  });
});
