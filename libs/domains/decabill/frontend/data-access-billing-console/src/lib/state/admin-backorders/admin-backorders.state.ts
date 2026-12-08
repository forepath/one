import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { createAction, createFeatureSelector, createReducer, createSelector, on, props, Store } from '@ngrx/store';
import {
  catchError,
  concatMap,
  from,
  map,
  mergeMap,
  type Observable,
  of,
  switchMap,
  toArray,
  withLatestFrom,
} from 'rxjs';

import { AdminBackordersService } from '../../services/admin-backorders.service';
import { BackordersService } from '../../services/backorders.service';
import { AdminArticleOrdersService } from '../../services/shop.service';
import type {
  AdminBackorderBulkItemResult,
  AdminBackorderRow,
  AdminBackordersBulkResult,
  AdminBackordersListParams,
  AdminBackordersPage,
  AdminBackordersSummary,
} from '../../types/admin-backorders.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

// ---- Actions ----

/** Actions on backorders: one row at a time, or a bulk retry of selected rows (each row reported individually). */
export type AdminBackorderMutation =
  | { kind: 'retryPlan'; id: string }
  | { kind: 'cancelPlan'; id: string }
  | { kind: 'retryArticle'; id: string }
  | { kind: 'declineArticle'; id: string; note?: string | null }
  | { kind: 'bulkRetry'; rows: AdminBackorderRow[] };

/** Status of the backorder / article order after a single-row action (e.g. still `backordered` after a retry). */
export interface AdminBackorderMutationOutcome {
  status: string | null;
  reason: string | null;
}

export const loadAdminBackorders = createAction(
  '[Admin Backorders] Load',
  props<{ params?: AdminBackordersListParams }>(),
);
export const loadAdminBackordersSuccess = createAction(
  '[Admin Backorders] Load Success',
  props<{ page: AdminBackordersPage }>(),
);
export const loadAdminBackordersFailure = createAction('[Admin Backorders] Load Failure', props<{ error: string }>());
export const loadAdminBackordersSummary = createAction('[Admin Backorders] Load Summary');
export const loadAdminBackordersSummarySuccess = createAction(
  '[Admin Backorders] Load Summary Success',
  props<{ summary: AdminBackordersSummary }>(),
);
export const mutateAdminBackorder = createAction(
  '[Admin Backorders] Mutate',
  props<{ mutation: AdminBackorderMutation }>(),
);
export const mutateAdminBackorderSuccess = createAction(
  '[Admin Backorders] Mutate Success',
  props<{
    kind: AdminBackorderMutation['kind'];
    id: string | null;
    outcome: AdminBackorderMutationOutcome | null;
    bulk: AdminBackordersBulkResult | null;
  }>(),
);
export const mutateAdminBackorderFailure = createAction(
  '[Admin Backorders] Mutate Failure',
  props<{ kind: AdminBackorderMutation['kind']; id: string | null; error: string }>(),
);
export const clearAdminBackordersError = createAction('[Admin Backorders] Clear Error');

// ---- State ----

export interface AdminBackordersState {
  items: AdminBackorderRow[];
  total: number;
  /** Last list query (the list reloads with it after an action). */
  params: AdminBackordersListParams | null;
  loading: boolean;
  error: string | null;
  summary: AdminBackordersSummary | null;
  mutating: boolean;
  mutationError: string | null;
}

export const initialAdminBackordersState: AdminBackordersState = {
  items: [],
  total: 0,
  params: null,
  loading: false,
  error: null,
  summary: null,
  mutating: false,
  mutationError: null,
};

export const adminBackordersReducer = createReducer(
  initialAdminBackordersState,
  on(loadAdminBackorders, (state, { params }) => ({ ...state, params: params ?? null, loading: true, error: null })),
  on(loadAdminBackordersSuccess, (state, { page }) => ({
    ...state,
    items: page.items,
    total: page.total,
    loading: false,
  })),
  on(loadAdminBackordersFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminBackordersSummarySuccess, (state, { summary }) => ({ ...state, summary })),
  on(mutateAdminBackorder, (state) => ({ ...state, mutating: true, mutationError: null })),
  on(mutateAdminBackorderSuccess, (state) => ({ ...state, mutating: false })),
  on(mutateAdminBackorderFailure, (state, { error }) => ({ ...state, mutating: false, mutationError: error })),
  on(clearAdminBackordersError, (state) => ({ ...state, mutationError: null })),
);

// ---- Selectors ----

export const selectAdminBackordersState = createFeatureSelector<AdminBackordersState>('adminBackorders');
export const selectAdminBackorders = createSelector(selectAdminBackordersState, (state) => state.items);
export const selectAdminBackordersTotal = createSelector(selectAdminBackordersState, (state) => state.total);
export const selectAdminBackordersParams = createSelector(selectAdminBackordersState, (state) => state.params);
export const selectAdminBackordersLoading = createSelector(selectAdminBackordersState, (state) => state.loading);
export const selectAdminBackordersError = createSelector(selectAdminBackordersState, (state) => state.error);
export const selectAdminBackordersSummary = createSelector(selectAdminBackordersState, (state) => state.summary);
export const selectAdminBackordersMutating = createSelector(selectAdminBackordersState, (state) => state.mutating);
export const selectAdminBackordersMutationError = createSelector(
  selectAdminBackordersState,
  (state) => state.mutationError,
);

// ---- Effects ----

interface AdminBackorderServices {
  backorders: BackordersService;
  articleOrders: AdminArticleOrdersService;
}

/** The single-row retry of a plan backorder or a backordered article order. */
function retryRow(
  services: AdminBackorderServices,
  row: Pick<AdminBackorderRow, 'kind' | 'id'>,
): Observable<AdminBackorderMutationOutcome> {
  return row.kind === 'plan'
    ? services.backorders
        .retryBackorder(row.id)
        .pipe(map((backorder) => ({ status: backorder.status, reason: backorder.failureReason ?? null })))
    : services.articleOrders
        .retry(row.id)
        .pipe(map((order) => ({ status: order.status, reason: order.backorderReason ?? null })));
}

function isDenied(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;

  return status === 401 || status === 403;
}

/** Retries every row (at most 4 at a time); each row is reported as succeeded, denied (401 / 403) or failed. */
export function runAdminBackordersBulkRetry(
  services: AdminBackorderServices,
  rows: readonly AdminBackorderRow[],
): Observable<AdminBackordersBulkResult> {
  return from(rows.map((row, index) => ({ row, index }))).pipe(
    mergeMap(
      ({ row, index }) =>
        retryRow(services, row).pipe(
          map((): { index: number; result: AdminBackorderBulkItemResult } => ({
            index,
            result: { item: row, outcome: 'succeeded' },
          })),
          catchError((error) =>
            of({
              index,
              result: {
                item: row,
                outcome: isDenied(error) ? ('denied' as const) : ('failed' as const),
                error: normalizeInventoryError(error),
              },
            }),
          ),
        ),
      4,
    ),
    toArray(),
    map((entries) => {
      const results = entries.sort((a, b) => a.index - b.index).map((entry) => entry.result);

      return {
        results,
        succeeded: results.filter((r) => r.outcome === 'succeeded').map((r) => r.item),
        denied: results.filter((r) => r.outcome === 'denied').map((r) => r.item),
        failed: results.filter((r) => r.outcome === 'failed').map((r) => r.item),
      };
    }),
  );
}

function runAdminBackorderMutation(
  services: AdminBackorderServices,
  mutation: AdminBackorderMutation,
): Observable<{ outcome: AdminBackorderMutationOutcome | null; bulk: AdminBackordersBulkResult | null }> {
  switch (mutation.kind) {
    case 'retryPlan':
      return retryRow(services, { kind: 'plan', id: mutation.id }).pipe(map((outcome) => ({ outcome, bulk: null })));
    case 'retryArticle':
      return retryRow(services, { kind: 'article', id: mutation.id }).pipe(map((outcome) => ({ outcome, bulk: null })));
    case 'cancelPlan':
      return services.backorders.cancelBackorder(mutation.id).pipe(
        map((backorder) => ({
          outcome: { status: backorder.status, reason: backorder.failureReason ?? null },
          bulk: null,
        })),
      );
    case 'declineArticle':
      return services.articleOrders.decline(mutation.id, mutation.note ?? null).pipe(
        map((order) => ({
          outcome: { status: order.status, reason: order.backorderReason ?? null },
          bulk: null,
        })),
      );
    case 'bulkRetry':
      return runAdminBackordersBulkRetry(services, mutation.rows).pipe(map((bulk) => ({ outcome: null, bulk })));
  }
}

export const loadAdminBackorders$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBackordersService)) =>
    actions$.pipe(
      ofType(loadAdminBackorders),
      switchMap(({ params }) =>
        service.list(params).pipe(
          map((page) => loadAdminBackordersSuccess({ page })),
          catchError((error) => of(loadAdminBackordersFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminBackordersSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminBackordersService)) =>
    actions$.pipe(
      ofType(loadAdminBackordersSummary, mutateAdminBackorderSuccess),
      switchMap(() =>
        service.summary().pipe(
          map((summary) => loadAdminBackordersSummarySuccess({ summary })),
          catchError(() => of({ type: '[Admin Backorders] Load Summary Ignored' })),
        ),
      ),
    ),
  { functional: true },
);

/** After an action the list reloads with the last query (rows leave the list when fulfilled, cancelled or declined). */
export const reloadAdminBackordersAfterMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(mutateAdminBackorderSuccess),
      withLatestFrom(store.select(selectAdminBackordersParams)),
      map(([, params]) => loadAdminBackorders({ params: params ?? undefined })),
    ),
  { functional: true },
);

export const mutateAdminBackorder$ = createEffect(
  (
    actions$ = inject(Actions),
    backorders = inject(BackordersService),
    articleOrders = inject(AdminArticleOrdersService),
  ) =>
    actions$.pipe(
      ofType(mutateAdminBackorder),
      concatMap(({ mutation }) =>
        runAdminBackorderMutation({ backorders, articleOrders }, mutation).pipe(
          map(({ outcome, bulk }) =>
            mutateAdminBackorderSuccess({
              kind: mutation.kind,
              id: 'id' in mutation ? mutation.id : null,
              outcome,
              bulk,
            }),
          ),
          catchError((error) =>
            of(
              mutateAdminBackorderFailure({
                kind: mutation.kind,
                id: 'id' in mutation ? mutation.id : null,
                error: normalizeInventoryError(error),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

// ---- Facade ----

@Injectable({
  providedIn: 'root',
})
export class AdminBackordersFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly backorders$ = this.store.select(selectAdminBackorders);
  readonly total$ = this.store.select(selectAdminBackordersTotal);
  readonly loading$ = this.store.select(selectAdminBackordersLoading);
  readonly error$ = this.store.select(selectAdminBackordersError);
  readonly summary$ = this.store.select(selectAdminBackordersSummary);
  readonly mutating$ = this.store.select(selectAdminBackordersMutating);
  readonly mutationError$ = this.store.select(selectAdminBackordersMutationError);
  /** Emits when an action finished successfully (with the outcome, or the per-row results of a bulk retry). */
  readonly mutated$ = this.actions$.pipe(ofType(mutateAdminBackorderSuccess));
  /** Emits when an action failed. */
  readonly mutationFailed$ = this.actions$.pipe(ofType(mutateAdminBackorderFailure));

  load(params?: AdminBackordersListParams): void {
    this.store.dispatch(loadAdminBackorders({ params }));
  }

  loadSummary(): void {
    this.store.dispatch(loadAdminBackordersSummary());
  }

  mutate(mutation: AdminBackorderMutation): void {
    this.store.dispatch(mutateAdminBackorder({ mutation }));
  }

  clearError(): void {
    this.store.dispatch(clearAdminBackordersError());
  }
}
