import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { createAction, createFeatureSelector, createReducer, createSelector, on, props, Store } from '@ngrx/store';
import { catchError, map, of, switchMap } from 'rxjs';

import { ShipmentsService } from '../../services/shipments.service';
import type { Shipment, ShipmentsListParams, ShipmentsPage, ShipmentsSummary } from '../../types/shipments.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

// ---- Actions ----

export const loadShipments = createAction('[Shipments] Load', props<{ params?: ShipmentsListParams }>());
export const loadShipmentsSuccess = createAction('[Shipments] Load Success', props<{ page: ShipmentsPage }>());
export const loadShipmentsFailure = createAction('[Shipments] Load Failure', props<{ error: string }>());
export const loadShipmentsSummary = createAction('[Shipments] Load Summary');
export const loadShipmentsSummarySuccess = createAction(
  '[Shipments] Load Summary Success',
  props<{ summary: ShipmentsSummary }>(),
);
export const loadShipmentsSummaryFailure = createAction('[Shipments] Load Summary Failure');

// ---- State ----

/** Customer shipments (shipped and delivered only; the API never lists open ones). */
export interface ShipmentsState {
  items: Shipment[];
  total: number;
  loading: boolean;
  error: string | null;
  /** Counts for the summary bar of the Orders page (null until loaded). */
  summary: ShipmentsSummary | null;
  /** The last summary load failed (the summary card shows a dash instead of spinning). */
  summaryFailed: boolean;
}

export const initialShipmentsState: ShipmentsState = {
  items: [],
  total: 0,
  loading: false,
  error: null,
  summary: null,
  summaryFailed: false,
};

export const shipmentsReducer = createReducer(
  initialShipmentsState,
  on(loadShipments, (state) => ({ ...state, loading: true, error: null })),
  on(loadShipmentsSuccess, (state, { page }) => ({ ...state, items: page.items, total: page.total, loading: false })),
  on(loadShipmentsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadShipmentsSummary, (state) => ({ ...state, summaryFailed: false })),
  on(loadShipmentsSummarySuccess, (state, { summary }) => ({ ...state, summary, summaryFailed: false })),
  on(loadShipmentsSummaryFailure, (state) => ({ ...state, summaryFailed: true })),
);

// ---- Selectors ----

export const selectShipmentsState = createFeatureSelector<ShipmentsState>('shipments');
export const selectShipments = createSelector(selectShipmentsState, (state) => state.items);
export const selectShipmentsTotal = createSelector(selectShipmentsState, (state) => state.total);
export const selectShipmentsLoading = createSelector(selectShipmentsState, (state) => state.loading);
export const selectShipmentsError = createSelector(selectShipmentsState, (state) => state.error);
export const selectShipmentsSummary = createSelector(selectShipmentsState, (state) => state.summary);
export const selectShipmentsSummaryFailed = createSelector(selectShipmentsState, (state) => state.summaryFailed);

// ---- Effects ----

export const loadShipments$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShipmentsService)) =>
    actions$.pipe(
      ofType(loadShipments),
      switchMap(({ params }) =>
        service.list(params).pipe(
          map((page) => loadShipmentsSuccess({ page })),
          catchError((error) => of(loadShipmentsFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadShipmentsSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(ShipmentsService)) =>
    actions$.pipe(
      ofType(loadShipmentsSummary),
      switchMap(() =>
        service.summary().pipe(
          map((summary) => loadShipmentsSummarySuccess({ summary })),
          catchError(() => of(loadShipmentsSummaryFailure())),
        ),
      ),
    ),
  { functional: true },
);

// ---- Facade ----

@Injectable({
  providedIn: 'root',
})
export class ShipmentsFacade {
  private readonly store = inject(Store);

  readonly shipments$ = this.store.select(selectShipments);
  readonly total$ = this.store.select(selectShipmentsTotal);
  readonly loading$ = this.store.select(selectShipmentsLoading);
  readonly error$ = this.store.select(selectShipmentsError);
  readonly summary$ = this.store.select(selectShipmentsSummary);
  readonly summaryFailed$ = this.store.select(selectShipmentsSummaryFailed);

  load(params?: ShipmentsListParams): void {
    this.store.dispatch(loadShipments({ params }));
  }

  loadSummary(): void {
    this.store.dispatch(loadShipmentsSummary());
  }
}
