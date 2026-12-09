import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, exhaustMap, map, mergeMap, type Observable, of, switchMap } from 'rxjs';

import { ShopService } from '../../services/shop.service';
import type { DeliveryAddress } from '../../types/shop.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

import {
  cancelArticleOrder,
  cancelArticleOrderFailure,
  cancelArticleOrderSuccess,
  loadArticleOrders,
  loadArticleOrdersFailure,
  loadArticleOrdersSuccess,
  loadArticleOrdersSummary,
  loadArticleOrdersSummaryFailure,
  loadArticleOrdersSummarySuccess,
  loadDeliveryAddresses,
  loadDeliveryAddressesFailure,
  loadDeliveryAddressesSuccess,
  loadShopArticle,
  loadShopArticleFailure,
  loadShopArticleSuccess,
  loadShopArticles,
  loadShopArticlesFailure,
  loadShopArticlesSuccess,
  loadShopPlanArticles,
  loadShopPlanArticlesFailure,
  loadShopPlanArticlesSuccess,
  mutateDeliveryAddress,
  mutateDeliveryAddressFailure,
  mutateDeliveryAddressSuccess,
  placeArticleOrder,
  placeArticleOrderFailure,
  placeArticleOrderSuccess,
  withdrawArticleOrder,
  withdrawArticleOrderFailure,
  withdrawArticleOrderSuccess,
  type DeliveryAddressMutation,
} from './shop.actions';

/** API error message (validation arrays joined), else a generic text. */
export const normalizeShopError = normalizeInventoryError;

export const loadShopArticles$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(loadShopArticles),
      switchMap(({ params }) =>
        service.listArticles(params).pipe(
          map((page) => loadShopArticlesSuccess({ page })),
          catchError((error) => of(loadShopArticlesFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadShopArticle$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(loadShopArticle),
      switchMap(({ id }) =>
        service.getArticle(id).pipe(
          map((article) => loadShopArticleSuccess({ article })),
          catchError((error) => of(loadShopArticleFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadShopPlanArticles$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(loadShopPlanArticles),
      mergeMap(({ planId }) =>
        service.getPlanArticles(planId).pipe(
          map((planArticles) => loadShopPlanArticlesSuccess({ planArticles })),
          catchError((error) => of(loadShopPlanArticlesFailure({ planId, error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadArticleOrders$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(loadArticleOrders),
      switchMap(({ params }) =>
        service.listArticleOrders(params).pipe(
          map((page) => loadArticleOrdersSuccess({ page })),
          catchError((error) => of(loadArticleOrdersFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadArticleOrdersSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(
        loadArticleOrdersSummary,
        placeArticleOrderSuccess,
        cancelArticleOrderSuccess,
        withdrawArticleOrderSuccess,
      ),
      switchMap(() =>
        service.getArticleOrdersSummary().pipe(
          map((summary) => loadArticleOrdersSummarySuccess({ summary })),
          catchError((error) => of(loadArticleOrdersSummaryFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const placeArticleOrder$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(placeArticleOrder),
      exhaustMap(({ dto }) =>
        service.placeArticleOrder(dto).pipe(
          map((order) => placeArticleOrderSuccess({ order })),
          catchError((error) => of(placeArticleOrderFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const cancelArticleOrder$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(cancelArticleOrder),
      exhaustMap(({ id }) =>
        service.cancelArticleOrder(id).pipe(
          map((order) => cancelArticleOrderSuccess({ order })),
          catchError((error) => of(cancelArticleOrderFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const withdrawArticleOrder$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(withdrawArticleOrder),
      exhaustMap(({ id }) =>
        service.withdrawArticleOrder(id).pipe(
          map((response) => withdrawArticleOrderSuccess({ response })),
          catchError((error) => of(withdrawArticleOrderFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadDeliveryAddresses$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(loadDeliveryAddresses, mutateDeliveryAddressSuccess),
      switchMap(() =>
        service.listDeliveryAddresses().pipe(
          map((response) => loadDeliveryAddressesSuccess({ response })),
          catchError((error) => of(loadDeliveryAddressesFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

function runDeliveryAddressMutation(
  service: ShopService,
  mutation: DeliveryAddressMutation,
): Observable<DeliveryAddress | null> {
  switch (mutation.kind) {
    case 'create':
      return service.createDeliveryAddress(mutation.dto);
    case 'update':
      return service.updateDeliveryAddress(mutation.id, mutation.dto);
    case 'setDefault':
      return service.setDefaultDeliveryAddress(mutation.id);
    case 'delete':
      return service.deleteDeliveryAddress(mutation.id).pipe(map((): DeliveryAddress | null => null));
  }
}

export const mutateDeliveryAddress$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShopService)) =>
    actions$.pipe(
      ofType(mutateDeliveryAddress),
      exhaustMap(({ mutation }) =>
        runDeliveryAddressMutation(service, mutation).pipe(
          map((address) => mutateDeliveryAddressSuccess({ address })),
          catchError((error) => of(mutateDeliveryAddressFailure({ error: normalizeShopError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
