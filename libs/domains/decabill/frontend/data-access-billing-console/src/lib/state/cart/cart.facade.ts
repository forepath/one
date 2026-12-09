import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { map } from 'rxjs';

import type {
  AddCartPlanItemDto,
  CartPromotionConflictResolution,
  CheckoutCartDto,
  UpdateCartDto,
  UpdateCartItemDto,
} from '../../types/cart.types';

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
  connectCart,
  disconnectCart,
  emptyCart,
  loadCart,
  loadCartSummary,
  removeCartItem,
  removeCartPromotionCode,
  setCartPageActive,
  setCartPanelOpen,
  toggleCartPanel,
  updateCart,
  updateCartItem,
  updateCartItemFailure,
  updateCartItemSuccess,
} from './cart.actions';
import {
  selectCart,
  selectCartApplyingCode,
  selectCartCheckingOut,
  selectCartCheckoutConflict,
  selectCartCheckoutError,
  selectCartCheckoutResult,
  selectCartCount,
  selectCartItems,
  selectCartLastError,
  selectCartLoadError,
  selectCartLoaded,
  selectCartLoading,
  selectCartMutating,
  selectCartPanelOpen,
  selectCartPromotionError,
  selectCartPromotionResult,
  selectCartRevision,
} from './cart.selectors';

/** Persisted cart of the signed-in customer: lines, shared checkout details, promotion codes, checkout, sidebar. */
@Injectable({
  providedIn: 'root',
})
export class CartFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly cart$ = this.store.select(selectCart);
  readonly items$ = this.store.select(selectCartItems);
  readonly count$ = this.store.select(selectCartCount);
  readonly revision$ = this.store.select(selectCartRevision);
  readonly loading$ = this.store.select(selectCartLoading);
  readonly loaded$ = this.store.select(selectCartLoaded);
  readonly loadError$ = this.store.select(selectCartLoadError);
  /** A line or detail change is in flight. */
  readonly mutating$ = this.store.select(selectCartMutating);
  /** Error of the latest failed change (null after the next change starts). */
  readonly lastError$ = this.store.select(selectCartLastError);
  readonly panelOpen$ = this.store.select(selectCartPanelOpen);
  readonly applyingCode$ = this.store.select(selectCartApplyingCode);
  /** Result of the latest code entry (conflicts to resolve, lines left out by the usage limit). */
  readonly promotionResult$ = this.store.select(selectCartPromotionResult);
  readonly promotionError$ = this.store.select(selectCartPromotionError);
  readonly checkingOut$ = this.store.select(selectCartCheckingOut);
  readonly checkoutResult$ = this.store.select(selectCartCheckoutResult);
  readonly checkoutError$ = this.store.select(selectCartCheckoutError);
  /** The checkout was rejected because the cart changed (it was reloaded for review). */
  readonly checkoutConflict$ = this.store.select(selectCartCheckoutConflict);

  /** Emits once a line was added (the sidebar opens). */
  readonly itemAdded$ = this.actions$.pipe(
    ofType(addCartItemSuccess),
    map(({ cart }) => cart),
  );
  /** Emits after adding a line succeeded (`error` null) or failed. */
  readonly addItemResult$ = this.actions$.pipe(
    ofType(addCartItemSuccess, addCartItemFailure),
    map((action) => ({ error: 'error' in action ? action.error : null })),
  );
  /** Emits after changing a line succeeded (`error` null) or failed. */
  readonly updateItemResult$ = this.actions$.pipe(
    ofType(updateCartItemSuccess, updateCartItemFailure),
    map((action) => ({
      id: action.id,
      error: 'error' in action ? action.error : null,
    })),
  );
  /** Emits after a code entry finished (success with its result, or failure). */
  readonly promotionApplied$ = this.actions$.pipe(ofType(applyCartPromotionCodeSuccess, applyCartPromotionCodeFailure));
  /** Emits after a checkout finished (success with the per-component result, or failure). */
  readonly checkoutCompleted$ = this.actions$.pipe(ofType(checkoutCartSuccess, checkoutCartFailure));

  /** Signed in: loads the counter and keeps it live. */
  connect(): void {
    this.store.dispatch(connectCart());
  }

  disconnect(): void {
    this.store.dispatch(disconnectCart());
  }

  load(): void {
    this.store.dispatch(loadCart());
  }

  loadSummary(): void {
    this.store.dispatch(loadCartSummary());
  }

  open(): void {
    this.store.dispatch(setCartPanelOpen({ open: true }));
  }

  close(): void {
    this.store.dispatch(setCartPanelOpen({ open: false }));
  }

  setPanelOpen(open: boolean): void {
    this.store.dispatch(setCartPanelOpen({ open }));
  }

  toggle(): void {
    this.store.dispatch(toggleCartPanel());
  }

  /** The checkout page is shown (keeps the full cart current while the sidebar is closed). */
  setPageActive(active: boolean): void {
    this.store.dispatch(setCartPageActive({ active }));
  }

  /** Adds the quantity (an article in the cart already gets the quantity added). */
  addArticle(articleId: string, quantity: number): void {
    this.store.dispatch(addCartItem({ dto: { kind: 'article', articleId, quantity } }));
  }

  addPlan(dto: Omit<AddCartPlanItemDto, 'kind'>): void {
    this.store.dispatch(addCartItem({ dto: { kind: 'plan', ...dto } }));
  }

  updateItem(id: string, dto: UpdateCartItemDto): void {
    this.store.dispatch(updateCartItem({ id, dto }));
  }

  removeItem(id: string): void {
    this.store.dispatch(removeCartItem({ id }));
  }

  /** Delivery address and customer note. */
  updateCart(dto: UpdateCartDto): void {
    this.store.dispatch(updateCart({ dto }));
  }

  empty(): void {
    this.store.dispatch(emptyCart());
  }

  applyCode(code: string, conflictResolution?: CartPromotionConflictResolution): void {
    this.store.dispatch(applyCartPromotionCode({ dto: conflictResolution ? { code, conflictResolution } : { code } }));
  }

  clearPromotionResult(): void {
    this.store.dispatch(clearCartPromotionResult());
  }

  removeCode(itemId: string): void {
    this.store.dispatch(removeCartPromotionCode({ itemId }));
  }

  checkout(dto: CheckoutCartDto): void {
    this.store.dispatch(checkoutCart({ dto }));
  }

  clearCheckoutResult(): void {
    this.store.dispatch(clearCheckoutResult());
  }

  clearError(): void {
    this.store.dispatch(clearCartError());
  }
}
