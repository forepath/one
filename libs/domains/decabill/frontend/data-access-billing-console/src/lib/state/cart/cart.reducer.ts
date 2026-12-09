import { createReducer, on } from '@ngrx/store';

import type { ApplyCartPromotionCodeResponse, Cart, CheckoutResponse } from '../../types/cart.types';

import {
  addCartItem,
  addCartItemFailure,
  addCartItemSuccess,
  applyCartPromotionCode,
  applyCartPromotionCodeFailure,
  applyCartPromotionCodeSuccess,
  checkoutCart,
  checkoutCartFailure,
  checkoutCartSuccess,
  clearCartError,
  clearCartPromotionResult,
  clearCheckoutResult,
  disconnectCart,
  emptyCart,
  emptyCartFailure,
  emptyCartSuccess,
  loadCart,
  loadCartFailure,
  loadCartSuccess,
  loadCartSummarySuccess,
  removeCartItem,
  removeCartItemFailure,
  removeCartItemSuccess,
  removeCartPromotionCode,
  removeCartPromotionCodeFailure,
  removeCartPromotionCodeSuccess,
  setCartPageActive,
  setCartPanelOpen,
  toggleCartPanel,
  updateCart,
  updateCartFailure,
  updateCartItem,
  updateCartItemFailure,
  updateCartItemSuccess,
  updateCartSuccess,
} from './cart.actions';

export const CART_FEATURE_KEY = 'cart';

/** localStorage key of the sidebar's open state (restored on the next visit). */
export const CART_PANEL_STORAGE_KEY = 'fpc.cart.open';

export interface CartState {
  /** Full cart with its live preview (null until loaded). */
  cart: Cart | null;
  /** Latest known revision and line count (summary, socket or full cart). */
  revision: number;
  count: number;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  /** Line and detail changes in flight (they run one after another). */
  pendingMutations: number;
  /** Error of the latest failed change. */
  lastError: string | null;
  applyingCode: boolean;
  promotionResult: ApplyCartPromotionCodeResponse | null;
  promotionError: string | null;
  checkingOut: boolean;
  checkoutResult: CheckoutResponse | null;
  checkoutError: string | null;
  /** The checkout was rejected because the cart changed since it was shown. */
  checkoutConflict: boolean;
  panelOpen: boolean;
  /** The checkout page is shown (keeps the full cart current while the sidebar is closed). */
  pageActive: boolean;
}

function readStoredPanelOpen(): boolean {
  try {
    return globalThis.localStorage?.getItem(CART_PANEL_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/** Initial state; the sidebar reopens the way the user left it. */
export function createInitialCartState(): CartState {
  return {
    cart: null,
    revision: 0,
    count: 0,
    loading: false,
    loaded: false,
    error: null,
    pendingMutations: 0,
    lastError: null,
    applyingCode: false,
    promotionResult: null,
    promotionError: null,
    checkingOut: false,
    checkoutResult: null,
    checkoutError: null,
    checkoutConflict: false,
    panelOpen: readStoredPanelOpen(),
    pageActive: false,
  };
}

export const initialCartState: CartState = createInitialCartState();

function withCart(state: CartState, cart: Cart): CartState {
  return { ...state, cart, revision: cart.revision, count: cart.count, loaded: true };
}

function startMutation(state: CartState): CartState {
  return { ...state, pendingMutations: state.pendingMutations + 1, lastError: null };
}

function mutationDone(state: CartState, cart: Cart): CartState {
  return { ...withCart(state, cart), pendingMutations: Math.max(0, state.pendingMutations - 1) };
}

function mutationFailed(state: CartState, error: string): CartState {
  return { ...state, pendingMutations: Math.max(0, state.pendingMutations - 1), lastError: error };
}

export const cartReducer = createReducer<CartState>(
  createInitialCartState(),
  on(disconnectCart, (state) => ({
    ...createInitialCartState(),
    panelOpen: state.panelOpen,
  })),
  on(loadCart, (state) => ({ ...state, loading: true, error: null })),
  on(loadCartSuccess, (state, { cart }) => ({ ...withCart(state, cart), loading: false })),
  on(loadCartFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadCartSummarySuccess, (state, { summary }) => ({
    ...state,
    revision: summary.revision,
    count: summary.count,
  })),
  on(addCartItem, updateCartItem, removeCartItem, updateCart, emptyCart, removeCartPromotionCode, startMutation),
  on(
    addCartItemSuccess,
    updateCartItemSuccess,
    removeCartItemSuccess,
    updateCartSuccess,
    emptyCartSuccess,
    removeCartPromotionCodeSuccess,
    (state, { cart }) => mutationDone(state, cart),
  ),
  on(
    addCartItemFailure,
    updateCartItemFailure,
    removeCartItemFailure,
    updateCartFailure,
    emptyCartFailure,
    removeCartPromotionCodeFailure,
    (state, { error }) => mutationFailed(state, error),
  ),
  on(clearCartError, (state) => ({ ...state, lastError: null, error: null })),
  on(applyCartPromotionCode, (state) => ({
    ...state,
    applyingCode: true,
    promotionResult: null,
    promotionError: null,
  })),
  on(applyCartPromotionCodeSuccess, (state, { result }) => ({
    ...withCart(state, result.cart),
    applyingCode: false,
    promotionResult: result,
  })),
  on(applyCartPromotionCodeFailure, (state, { error }) => ({ ...state, applyingCode: false, promotionError: error })),
  on(clearCartPromotionResult, (state) => ({ ...state, promotionResult: null, promotionError: null })),
  on(checkoutCart, (state) => ({
    ...state,
    checkingOut: true,
    checkoutResult: null,
    checkoutError: null,
    checkoutConflict: false,
  })),
  on(checkoutCartSuccess, (state, { result }) => ({
    ...withCart(state, result.cart),
    checkingOut: false,
    checkoutResult: result,
  })),
  on(checkoutCartFailure, (state, { error, conflict }) => ({
    ...state,
    checkingOut: false,
    checkoutError: error,
    checkoutConflict: conflict,
  })),
  on(clearCheckoutResult, (state) => ({
    ...state,
    checkoutResult: null,
    checkoutError: null,
    checkoutConflict: false,
  })),
  on(setCartPanelOpen, (state, { open }) => ({ ...state, panelOpen: open })),
  on(toggleCartPanel, (state) => ({ ...state, panelOpen: !state.panelOpen })),
  on(setCartPageActive, (state, { active }) => ({ ...state, pageActive: active })),
);
