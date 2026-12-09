import { inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT, resolveApiWebsocketUrl } from '@forepath/decabill/frontend/util-configuration';
import { createSocketAuthOption, OidcAuthService, resolveAuthorizationHeader$ } from '@forepath/identity/frontend';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  concatMap,
  EMPTY,
  exhaustMap,
  filter,
  fromEvent,
  map,
  merge,
  of,
  skip,
  switchMap,
  take,
  takeUntil,
  tap,
  withLatestFrom,
} from 'rxjs';
import { io, Socket } from 'socket.io-client';

import { resolveBillingTenantId } from '../../interceptors/tenant.interceptor';
import { CartService } from '../../services/cart.service';
import type { CartUpdatedPayload } from '../../types/cart.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

import {
  addCartItem,
  addCartItemFailure,
  addCartItemSuccess,
  applyCartPromotionCode,
  applyCartPromotionCodeFailure,
  applyCartPromotionCodeSuccess,
  cartSocketUpdated,
  checkoutCart,
  checkoutCartFailure,
  checkoutCartSuccess,
  connectCart,
  disconnectCart,
  emptyCart,
  emptyCartFailure,
  emptyCartSuccess,
  loadCart,
  loadCartFailure,
  loadCartSuccess,
  loadCartSummary,
  loadCartSummaryFailure,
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
import { CART_PANEL_STORAGE_KEY } from './cart.reducer';
import { selectCartPanelOpen, selectCartState } from './cart.selectors';

/** API error message (validation arrays joined), else a generic text. */
export const normalizeCartError = normalizeInventoryError;

function isConflict(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { status?: unknown }).status === 409;
}

// ---- Live updates ----

/**
 * The cart's own connection to the billing socket (the dashboard socket only lives on the overview page). The server
 * pushes `cartUpdated` to every socket of the same user after each change of the cart.
 */
let cartSocketInstance: Socket | null = null;

export function getCartSocketInstance(): Socket | null {
  return cartSocketInstance;
}

function closeCartSocket(): void {
  if (cartSocketInstance) {
    cartSocketInstance.disconnect();
    cartSocketInstance = null;
  }
}

export const connectCartSocket$ = createEffect(
  (
    actions$ = inject(Actions),
    environment = inject<Environment>(ENVIRONMENT),
    oidcAuthService = inject(OidcAuthService),
  ) =>
    actions$.pipe(
      ofType(connectCart),
      switchMap(() => {
        closeCartSocket();
        const websocketUrl = resolveApiWebsocketUrl(environment.billing.urls.websocket, 'default');

        if (!websocketUrl) {
          return EMPTY;
        }

        return resolveAuthorizationHeader$(environment.authentication.config, oidcAuthService).pipe(
          take(1),
          switchMap((authHeader) => {
            if (!authHeader) {
              return EMPTY;
            }

            cartSocketInstance = io(websocketUrl, {
              transports: ['websocket'],
              reconnection: true,
              reconnectionAttempts: 5,
              reconnectionDelay: 1000,
              reconnectionDelayMax: 5000,
              randomizationFactor: 0.5,
              extraHeaders: {
                'X-Tenant': resolveBillingTenantId(environment),
              },
              auth: createSocketAuthOption(environment.authentication.config, authHeader, {
                tenantId: resolveBillingTenantId(environment),
              }),
            });

            const socket = cartSocketInstance;

            // The per-user room is joined again after every (re)connect.
            socket.on('connect', () => {
              socket.emit('subscribeCart');
            });

            // Pushes missed while disconnected: compare the counter after a reconnect.
            const reconnected$ = fromEvent(socket, 'connect').pipe(
              skip(1),
              map(() => loadCartSummary()),
            );
            const updated$ = fromEvent<CartUpdatedPayload>(socket, 'cartUpdated').pipe(
              map((payload) => cartSocketUpdated({ revision: payload.revision, count: payload.count })),
            );

            return merge(updated$, reconnected$);
          }),
          catchError(() => EMPTY),
          takeUntil(actions$.pipe(ofType(disconnectCart))),
        );
      }),
    ),
  { functional: true },
);

export const disconnectCartSocket$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(disconnectCart),
      tap(() => closeCartSocket()),
    ),
  { functional: true, dispatch: false },
);

/** Signed in: the counter, and the full cart when the sidebar is open already. */
export const loadCartOnConnect$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(connectCart),
      withLatestFrom(store.select(selectCartPanelOpen)),
      map(([, panelOpen]) => (panelOpen ? loadCart() : loadCartSummary())),
    ),
  { functional: true },
);

/** Fallback for missed pushes (socket unavailable, sleeping tab): refresh the counter when the window gets focus. */
export const refreshCartOnFocus$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(connectCart),
      switchMap(() => {
        const target = globalThis.window;

        if (!target) {
          return EMPTY;
        }

        return fromEvent(target, 'focus').pipe(
          map(() => loadCartSummary()),
          takeUntil(actions$.pipe(ofType(disconnectCart))),
        );
      }),
    ),
  { functional: true },
);

/** A newer revision was pushed: reload the full cart while it is shown, else only the counter. */
export const cartSocketUpdated$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(cartSocketUpdated),
      withLatestFrom(store.select(selectCartState)),
      filter(([{ revision }, state]) => revision > state.revision),
      map(([, state]) => (state.panelOpen || state.pageActive ? loadCart() : loadCartSummary())),
    ),
  { functional: true },
);

/** The counter shows a newer revision than the loaded cart while it is shown: reload it. */
export const reloadStaleCart$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(loadCartSummarySuccess),
      withLatestFrom(store.select(selectCartState)),
      filter(
        ([{ summary }, state]) =>
          (state.panelOpen || state.pageActive) &&
          !state.loading &&
          (state.cart === null || summary.revision > state.cart.revision),
      ),
      map(() => loadCart()),
    ),
  { functional: true },
);

// ---- Loading ----

export const loadCart$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(loadCart),
      switchMap(() =>
        service.getCart().pipe(
          map((cart) => loadCartSuccess({ cart })),
          catchError((error) => of(loadCartFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadCartSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(loadCartSummary),
      switchMap(() =>
        service.getSummary().pipe(
          map((summary) => loadCartSummarySuccess({ summary })),
          catchError((error) => of(loadCartSummaryFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** Opening the sidebar shows the current cart (prices and stock are live). */
export const loadCartWhenPanelOpens$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setCartPanelOpen, toggleCartPanel),
      switchMap(() => store.select(selectCartPanelOpen).pipe(take(1))),
      filter((open) => open),
      map(() => loadCart()),
    ),
  { functional: true },
);

/** The checkout page shows the current cart. */
export const loadCartWhenPageShown$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(setCartPageActive),
      filter(({ active }) => active),
      map(() => loadCart()),
    ),
  { functional: true },
);

/** Remembers whether the sidebar is open (restored on the next visit). */
export const persistCartPanel$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setCartPanelOpen, toggleCartPanel),
      switchMap(() => store.select(selectCartPanelOpen).pipe(take(1))),
      tap((open) => {
        try {
          globalThis.localStorage?.setItem(CART_PANEL_STORAGE_KEY, String(open));
        } catch {
          // Storage may be unavailable (private mode); the sidebar then simply starts closed.
        }
      }),
    ),
  { functional: true, dispatch: false },
);

// ---- Changes (one after another, in the order they were made) ----

export const addCartItem$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(addCartItem),
      concatMap(({ dto }) =>
        service.addItem(dto).pipe(
          map((cart) => addCartItemSuccess({ cart })),
          catchError((error) => of(addCartItemFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateCartItem$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(updateCartItem),
      concatMap(({ id, dto }) =>
        service.updateItem(id, dto).pipe(
          map((cart) => updateCartItemSuccess({ id, cart })),
          catchError((error) => of(updateCartItemFailure({ id, error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeCartItem$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(removeCartItem),
      concatMap(({ id }) =>
        service.removeItem(id).pipe(
          map((cart) => removeCartItemSuccess({ cart })),
          catchError((error) => of(removeCartItemFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateCart$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(updateCart),
      concatMap(({ dto }) =>
        service.updateCart(dto).pipe(
          map((cart) => updateCartSuccess({ cart })),
          catchError((error) => of(updateCartFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const emptyCart$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(emptyCart),
      concatMap(() =>
        service.clearCart().pipe(
          map((cart) => emptyCartSuccess({ cart })),
          catchError((error) => of(emptyCartFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const applyCartPromotionCode$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(applyCartPromotionCode),
      exhaustMap(({ dto }) =>
        service.applyPromotionCode(dto).pipe(
          map((result) => applyCartPromotionCodeSuccess({ result })),
          catchError((error) => of(applyCartPromotionCodeFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeCartPromotionCode$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(removeCartPromotionCode),
      concatMap(({ itemId }) =>
        service.removePromotionCode(itemId).pipe(
          map((cart) => removeCartPromotionCodeSuccess({ cart })),
          catchError((error) => of(removeCartPromotionCodeFailure({ error: normalizeCartError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

// ---- Checkout ----

export const checkoutCart$ = createEffect(
  (actions$ = inject(Actions), service = inject(CartService)) =>
    actions$.pipe(
      ofType(checkoutCart),
      exhaustMap(({ dto }) =>
        service.checkout(dto).pipe(
          map((result) => checkoutCartSuccess({ result })),
          catchError((error) =>
            of(checkoutCartFailure({ error: normalizeCartError(error), conflict: isConflict(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** The cart changed since it was shown: reload it for review. */
export const reloadCartAfterCheckoutConflict$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(checkoutCartFailure),
      filter(({ conflict }) => conflict),
      map(() => loadCart()),
    ),
  { functional: true },
);
