import { createAction, props } from '@ngrx/store';

import type {
  AddCartItemDto,
  ApplyCartPromotionCodeDto,
  ApplyCartPromotionCodeResponse,
  Cart,
  CartSummary,
  CartUpdatedPayload,
  CheckoutCartDto,
  CheckoutResponse,
  UpdateCartDto,
  UpdateCartItemDto,
} from '../../types/cart.types';

// ---- Live updates (own socket connection, see cart.effects.ts) ----

/** Signed in: loads the counter and opens the live connection. */
export const connectCart = createAction('[Cart] Connect');
/** Signed out / shell destroyed: closes the live connection and forgets the cart. */
export const disconnectCart = createAction('[Cart] Disconnect');
export const cartSocketUpdated = createAction('[Cart] Socket Updated', props<CartUpdatedPayload>());

// ---- Loading ----

export const loadCart = createAction('[Cart] Load');
export const loadCartSuccess = createAction('[Cart] Load Success', props<{ cart: Cart }>());
export const loadCartFailure = createAction('[Cart] Load Failure', props<{ error: string }>());

export const loadCartSummary = createAction('[Cart] Load Summary');
export const loadCartSummarySuccess = createAction('[Cart] Load Summary Success', props<{ summary: CartSummary }>());
export const loadCartSummaryFailure = createAction('[Cart] Load Summary Failure', props<{ error: string }>());

// ---- Lines ----

export const addCartItem = createAction('[Cart] Add Item', props<{ dto: AddCartItemDto }>());
export const addCartItemSuccess = createAction('[Cart] Add Item Success', props<{ cart: Cart }>());
export const addCartItemFailure = createAction('[Cart] Add Item Failure', props<{ error: string }>());

export const updateCartItem = createAction('[Cart] Update Item', props<{ id: string; dto: UpdateCartItemDto }>());
export const updateCartItemSuccess = createAction('[Cart] Update Item Success', props<{ id: string; cart: Cart }>());
export const updateCartItemFailure = createAction('[Cart] Update Item Failure', props<{ id: string; error: string }>());

export const removeCartItem = createAction('[Cart] Remove Item', props<{ id: string }>());
export const removeCartItemSuccess = createAction('[Cart] Remove Item Success', props<{ cart: Cart }>());
export const removeCartItemFailure = createAction('[Cart] Remove Item Failure', props<{ error: string }>());

// ---- Shared checkout details ----

export const updateCart = createAction('[Cart] Update', props<{ dto: UpdateCartDto }>());
export const updateCartSuccess = createAction('[Cart] Update Success', props<{ cart: Cart }>());
export const updateCartFailure = createAction('[Cart] Update Failure', props<{ error: string }>());

export const emptyCart = createAction('[Cart] Empty');
export const emptyCartSuccess = createAction('[Cart] Empty Success', props<{ cart: Cart }>());
export const emptyCartFailure = createAction('[Cart] Empty Failure', props<{ error: string }>());

// ---- Promotion codes ----

export const applyCartPromotionCode = createAction(
  '[Cart] Apply Promotion Code',
  props<{ dto: ApplyCartPromotionCodeDto }>(),
);
export const applyCartPromotionCodeSuccess = createAction(
  '[Cart] Apply Promotion Code Success',
  props<{ result: ApplyCartPromotionCodeResponse }>(),
);
export const applyCartPromotionCodeFailure = createAction(
  '[Cart] Apply Promotion Code Failure',
  props<{ error: string }>(),
);
export const clearCartPromotionResult = createAction('[Cart] Clear Promotion Result');

export const removeCartPromotionCode = createAction('[Cart] Remove Promotion Code', props<{ itemId: string }>());
export const removeCartPromotionCodeSuccess = createAction(
  '[Cart] Remove Promotion Code Success',
  props<{ cart: Cart }>(),
);
export const removeCartPromotionCodeFailure = createAction(
  '[Cart] Remove Promotion Code Failure',
  props<{ error: string }>(),
);

// ---- Checkout ----

export const checkoutCart = createAction('[Cart] Checkout', props<{ dto: CheckoutCartDto }>());
export const checkoutCartSuccess = createAction('[Cart] Checkout Success', props<{ result: CheckoutResponse }>());
/** `conflict`: the cart changed since it was shown (409); it is reloaded for review. */
export const checkoutCartFailure = createAction(
  '[Cart] Checkout Failure',
  props<{ error: string; conflict: boolean }>(),
);
export const clearCheckoutResult = createAction('[Cart] Clear Checkout Result');

export const clearCartError = createAction('[Cart] Clear Error');

// ---- Sidebar ----

export const setCartPanelOpen = createAction('[Cart] Set Panel Open', props<{ open: boolean }>());
export const toggleCartPanel = createAction('[Cart] Toggle Panel');
/** The checkout page shows the full cart: live updates reload it even while the sidebar is closed. */
export const setCartPageActive = createAction('[Cart] Set Page Active', props<{ active: boolean }>());
