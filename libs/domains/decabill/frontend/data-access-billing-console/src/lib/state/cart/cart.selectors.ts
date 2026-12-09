import { createFeatureSelector, createSelector } from '@ngrx/store';

import { CART_FEATURE_KEY, type CartState } from './cart.reducer';

export const selectCartState = createFeatureSelector<CartState>(CART_FEATURE_KEY);

export const selectCart = createSelector(selectCartState, (state) => state.cart);
export const selectCartItems = createSelector(selectCart, (cart) => cart?.items ?? []);
export const selectCartRevision = createSelector(selectCartState, (state) => state.revision);
export const selectCartCount = createSelector(selectCartState, (state) => state.count);
export const selectCartLoading = createSelector(selectCartState, (state) => state.loading);
export const selectCartLoaded = createSelector(selectCartState, (state) => state.loaded);
export const selectCartLoadError = createSelector(selectCartState, (state) => state.error);
export const selectCartMutating = createSelector(selectCartState, (state) => state.pendingMutations > 0);
export const selectCartLastError = createSelector(selectCartState, (state) => state.lastError);
export const selectCartApplyingCode = createSelector(selectCartState, (state) => state.applyingCode);
export const selectCartPromotionResult = createSelector(selectCartState, (state) => state.promotionResult);
export const selectCartPromotionError = createSelector(selectCartState, (state) => state.promotionError);
export const selectCartCheckingOut = createSelector(selectCartState, (state) => state.checkingOut);
export const selectCartCheckoutResult = createSelector(selectCartState, (state) => state.checkoutResult);
export const selectCartCheckoutError = createSelector(selectCartState, (state) => state.checkoutError);
export const selectCartCheckoutConflict = createSelector(selectCartState, (state) => state.checkoutConflict);
export const selectCartPanelOpen = createSelector(selectCartState, (state) => state.panelOpen);
export const selectCartPageActive = createSelector(selectCartState, (state) => state.pageActive);
/** The full cart should be kept current (sidebar open or checkout page shown). */
export const selectCartDetailVisible = createSelector(selectCartState, (state) => state.panelOpen || state.pageActive);
/** A newer revision is known (summary or socket) than the loaded cart shows. */
export const selectCartStale = createSelector(
  selectCartState,
  (state) => state.cart !== null && state.revision > state.cart.revision,
);
