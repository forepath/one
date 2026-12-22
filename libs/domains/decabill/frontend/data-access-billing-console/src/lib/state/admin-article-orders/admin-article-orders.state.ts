import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { createAction, createFeatureSelector, createReducer, createSelector, on, props, Store } from '@ngrx/store';
import { catchError, exhaustMap, map, of, switchMap } from 'rxjs';

import { AdminArticleOrdersService } from '../../services/shop.service';
import type {
  AdminArticleOrdersListParams,
  ArticleOrder,
  ArticleOrdersPage,
  ArticleOrdersSummary,
  ArticleOrderWithdrawResponse,
} from '../../types/shop.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

// ---- Actions ----

export const loadAdminArticleOrders = createAction(
  '[Admin Article Orders] Load',
  props<{ params?: AdminArticleOrdersListParams }>(),
);
export const loadAdminArticleOrdersSuccess = createAction(
  '[Admin Article Orders] Load Success',
  props<{ page: ArticleOrdersPage }>(),
);
export const loadAdminArticleOrdersFailure = createAction(
  '[Admin Article Orders] Load Failure',
  props<{ error: string }>(),
);
export const loadAdminArticleOrdersSummary = createAction('[Admin Article Orders] Load Summary');
export const loadAdminArticleOrdersSummarySuccess = createAction(
  '[Admin Article Orders] Load Summary Success',
  props<{ summary: ArticleOrdersSummary }>(),
);
export const decideAdminArticleOrder = createAction(
  '[Admin Article Orders] Decide',
  props<{ id: string; decision: 'confirm' | 'decline' | 'close'; note?: string | null }>(),
);
export const decideAdminArticleOrderSuccess = createAction(
  '[Admin Article Orders] Decide Success',
  props<{ order: ArticleOrder }>(),
);
export const decideAdminArticleOrderFailure = createAction(
  '[Admin Article Orders] Decide Failure',
  props<{ error: string }>(),
);

/** Statutory withdrawal on behalf of the customer (shares the `deciding` flag and error with the decisions). */
export const withdrawAdminArticleOrder = createAction(
  '[Admin Article Orders] Withdraw',
  props<{ id: string; note?: string | null }>(),
);
export const withdrawAdminArticleOrderSuccess = createAction(
  '[Admin Article Orders] Withdraw Success',
  props<{ response: ArticleOrderWithdrawResponse }>(),
);
export const withdrawAdminArticleOrderFailure = createAction(
  '[Admin Article Orders] Withdraw Failure',
  props<{ error: string }>(),
);

/** Clears the last decision / withdrawal error (a dialog opens fresh). */
export const clearAdminArticleOrdersMutationError = createAction('[Admin Article Orders] Clear Mutation Error');

// ---- State ----

export interface AdminArticleOrdersState {
  items: ArticleOrder[];
  total: number;
  loading: boolean;
  deciding: boolean;
  error: string | null;
  /** Failed decision / withdrawal (shown in the open dialog); `error` holds load errors only. */
  mutationError: string | null;
  summary: ArticleOrdersSummary | null;
}

export const initialAdminArticleOrdersState: AdminArticleOrdersState = {
  items: [],
  total: 0,
  loading: false,
  deciding: false,
  error: null,
  mutationError: null,
  summary: null,
};

export const adminArticleOrdersReducer = createReducer(
  initialAdminArticleOrdersState,
  on(loadAdminArticleOrders, (state) => ({ ...state, loading: true, error: null })),
  on(loadAdminArticleOrdersSuccess, (state, { page }) => ({
    ...state,
    items: page.items,
    total: page.total,
    loading: false,
  })),
  on(loadAdminArticleOrdersFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminArticleOrdersSummarySuccess, (state, { summary }) => ({ ...state, summary })),
  on(decideAdminArticleOrder, (state) => ({ ...state, deciding: true, mutationError: null })),
  on(decideAdminArticleOrderSuccess, (state, { order }) => ({
    ...state,
    deciding: false,
    items: state.items.map((item) => (item.id === order.id ? order : item)),
  })),
  on(decideAdminArticleOrderFailure, (state, { error }) => ({ ...state, deciding: false, mutationError: error })),
  on(withdrawAdminArticleOrder, (state) => ({ ...state, deciding: true, mutationError: null })),
  on(withdrawAdminArticleOrderSuccess, (state, { response }) => ({
    ...state,
    deciding: false,
    items: state.items.map((item) => (item.id === response.id ? response : item)),
  })),
  on(withdrawAdminArticleOrderFailure, (state, { error }) => ({ ...state, deciding: false, mutationError: error })),
  on(clearAdminArticleOrdersMutationError, (state) => ({ ...state, mutationError: null })),
);

// ---- Selectors ----

export const selectAdminArticleOrdersState = createFeatureSelector<AdminArticleOrdersState>('adminArticleOrders');
export const selectAdminArticleOrders = createSelector(selectAdminArticleOrdersState, (state) => state.items);
export const selectAdminArticleOrdersTotal = createSelector(selectAdminArticleOrdersState, (state) => state.total);
export const selectAdminArticleOrdersLoading = createSelector(selectAdminArticleOrdersState, (state) => state.loading);
export const selectAdminArticleOrdersDeciding = createSelector(
  selectAdminArticleOrdersState,
  (state) => state.deciding,
);
export const selectAdminArticleOrdersError = createSelector(selectAdminArticleOrdersState, (state) => state.error);
export const selectAdminArticleOrdersMutationError = createSelector(
  selectAdminArticleOrdersState,
  (state) => state.mutationError,
);
export const selectAdminArticleOrdersSummary = createSelector(selectAdminArticleOrdersState, (state) => state.summary);

// ---- Effects ----

export const loadAdminArticleOrders$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminArticleOrdersService)) =>
    actions$.pipe(
      ofType(loadAdminArticleOrders),
      switchMap(({ params }) =>
        service.list(params).pipe(
          map((page) => loadAdminArticleOrdersSuccess({ page })),
          catchError((error) => of(loadAdminArticleOrdersFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminArticleOrdersSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminArticleOrdersService)) =>
    actions$.pipe(
      ofType(loadAdminArticleOrdersSummary, decideAdminArticleOrderSuccess, withdrawAdminArticleOrderSuccess),
      switchMap(() =>
        service.summary().pipe(
          map((summary) => loadAdminArticleOrdersSummarySuccess({ summary })),
          catchError(() => of({ type: '[Admin Article Orders] Load Summary Ignored' })),
        ),
      ),
    ),
  { functional: true },
);

export const decideAdminArticleOrder$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminArticleOrdersService)) =>
    actions$.pipe(
      ofType(decideAdminArticleOrder),
      exhaustMap(({ id, decision, note }) =>
        (decision === 'confirm'
          ? service.confirm(id, note)
          : decision === 'close'
            ? service.close(id, note)
            : service.decline(id, note)
        ).pipe(
          map((order) => decideAdminArticleOrderSuccess({ order })),
          catchError((error) => of(decideAdminArticleOrderFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const withdrawAdminArticleOrder$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminArticleOrdersService)) =>
    actions$.pipe(
      ofType(withdrawAdminArticleOrder),
      exhaustMap(({ id, note }) =>
        service.withdraw(id, note).pipe(
          map((response) => withdrawAdminArticleOrderSuccess({ response })),
          catchError((error) => of(withdrawAdminArticleOrderFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const ADMIN_ARTICLE_ORDERS_EFFECTS = {
  loadAdminArticleOrders$,
  loadAdminArticleOrdersSummary$,
  decideAdminArticleOrder$,
  withdrawAdminArticleOrder$,
};

// ---- Facade ----

@Injectable({
  providedIn: 'root',
})
export class AdminArticleOrdersFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly orders$ = this.store.select(selectAdminArticleOrders);
  readonly total$ = this.store.select(selectAdminArticleOrdersTotal);
  readonly loading$ = this.store.select(selectAdminArticleOrdersLoading);
  readonly deciding$ = this.store.select(selectAdminArticleOrdersDeciding);
  readonly error$ = this.store.select(selectAdminArticleOrdersError);
  /** Failed decision / withdrawal; `error$` holds load errors only. */
  readonly mutationError$ = this.store.select(selectAdminArticleOrdersMutationError);
  readonly summary$ = this.store.select(selectAdminArticleOrdersSummary);
  /** Emits when a decision finished (success or failure). */
  readonly decided$ = this.actions$.pipe(ofType(decideAdminArticleOrderSuccess, decideAdminArticleOrderFailure));
  /** Emits the response of every successful withdrawal (order and what happened to its invoice). */
  readonly withdrawn$ = this.actions$.pipe(
    ofType(withdrawAdminArticleOrderSuccess),
    map(({ response }) => response),
  );

  load(params?: AdminArticleOrdersListParams): void {
    this.store.dispatch(loadAdminArticleOrders({ params }));
  }

  loadSummary(): void {
    this.store.dispatch(loadAdminArticleOrdersSummary());
  }

  confirm(id: string, note?: string | null): void {
    this.store.dispatch(decideAdminArticleOrder({ id, decision: 'confirm', note }));
  }

  close(id: string, note?: string | null): void {
    this.store.dispatch(decideAdminArticleOrder({ id, decision: 'close', note }));
  }

  decline(id: string, note?: string | null): void {
    this.store.dispatch(decideAdminArticleOrder({ id, decision: 'decline', note }));
  }

  clearMutationError(): void {
    this.store.dispatch(clearAdminArticleOrdersMutationError());
  }

  /** Statutory withdrawal on behalf of the customer (until fulfilment started). */
  withdraw(id: string, note?: string | null): void {
    this.store.dispatch(withdrawAdminArticleOrder({ id, note }));
  }
}
