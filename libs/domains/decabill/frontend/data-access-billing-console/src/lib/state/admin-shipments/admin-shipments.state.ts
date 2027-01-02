import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { createAction, createFeatureSelector, createReducer, createSelector, on, props, Store } from '@ngrx/store';
import { catchError, concatMap, map, type Observable, of, switchMap, withLatestFrom } from 'rxjs';

import { AdminShipmentsService } from '../../services/shipments.service';
import type {
  Shipment,
  ShipmentCarrier,
  ShipmentCarrierCostDto,
  ShipmentCarrierDataDto,
  ShipmentsListParams,
  ShipmentsPage,
  ShipmentsSummary,
} from '../../types/shipments.types';
import { normalizeInventoryError } from '../inventory/inventory.effects';

// ---- Actions ----

/** Changes of a shipment (one at a time; the dialogs close on success). */
export type AdminShipmentMutation =
  | { kind: 'create'; requestIds: string[]; dto?: ShipmentCarrierDataDto }
  | { kind: 'update'; id: string; dto: ShipmentCarrierDataDto }
  | { kind: 'addRequests'; id: string; requestIds: string[] }
  | { kind: 'removeRequest'; id: string; requestId: string }
  | { kind: 'ship'; id: string; dto?: ShipmentCarrierDataDto }
  | { kind: 'deliver'; id: string }
  | { kind: 'carrierCost'; id: string; dto: ShipmentCarrierCostDto }
  | { kind: 'delete'; id: string };

export const loadAdminShipments = createAction('[Admin Shipments] Load', props<{ params?: ShipmentsListParams }>());
export const loadAdminShipmentsSuccess = createAction(
  '[Admin Shipments] Load Success',
  props<{ page: ShipmentsPage }>(),
);
export const loadAdminShipmentsFailure = createAction('[Admin Shipments] Load Failure', props<{ error: string }>());
export const loadAdminShipmentsSummary = createAction('[Admin Shipments] Load Summary');
export const loadAdminShipmentsSummarySuccess = createAction(
  '[Admin Shipments] Load Summary Success',
  props<{ summary: ShipmentsSummary }>(),
);
export const loadShipmentCarriers = createAction('[Admin Shipments] Load Carriers');
export const loadShipmentCarriersSuccess = createAction(
  '[Admin Shipments] Load Carriers Success',
  props<{ carriers: ShipmentCarrier[] }>(),
);
export const loadShipmentCarriersFailure = createAction(
  '[Admin Shipments] Load Carriers Failure',
  props<{ error: string }>(),
);
export const mutateAdminShipment = createAction(
  '[Admin Shipments] Mutate',
  props<{ mutation: AdminShipmentMutation }>(),
);
export const mutateAdminShipmentSuccess = createAction(
  '[Admin Shipments] Mutate Success',
  props<{ kind: AdminShipmentMutation['kind']; id: string | null; shipment: Shipment | null }>(),
);
export const mutateAdminShipmentFailure = createAction(
  '[Admin Shipments] Mutate Failure',
  props<{ kind: AdminShipmentMutation['kind']; error: string }>(),
);
export const clearAdminShipmentsError = createAction('[Admin Shipments] Clear Error');

// ---- State ----

export interface AdminShipmentsState {
  items: Shipment[];
  total: number;
  loading: boolean;
  error: string | null;
  summary: ShipmentsSummary | null;
  carriers: ShipmentCarrier[];
  mutating: boolean;
  mutationError: string | null;
  /** Last list query: actions reload with it (a shipped / delivered / deleted row may leave the filtered list). */
  params: ShipmentsListParams | null;
}

export const initialAdminShipmentsState: AdminShipmentsState = {
  items: [],
  total: 0,
  loading: false,
  error: null,
  summary: null,
  carriers: [],
  mutating: false,
  mutationError: null,
  params: null,
};

export const adminShipmentsReducer = createReducer(
  initialAdminShipmentsState,
  on(loadAdminShipments, (state, { params }) => ({ ...state, params: params ?? null, loading: true, error: null })),
  on(loadAdminShipmentsSuccess, (state, { page }) => ({
    ...state,
    items: page.items,
    total: page.total,
    loading: false,
  })),
  on(loadAdminShipmentsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminShipmentsSummarySuccess, (state, { summary }) => ({ ...state, summary })),
  on(loadShipmentCarriersSuccess, (state, { carriers }) => ({ ...state, carriers })),
  on(loadShipmentCarriersFailure, (state, { error }) => ({ ...state, mutationError: error })),
  on(mutateAdminShipment, (state) => ({ ...state, mutating: true, mutationError: null })),
  on(mutateAdminShipmentSuccess, (state, { kind, id, shipment }) => {
    if (kind === 'delete') {
      const items = state.items.filter((item) => item.id !== id);

      return {
        ...state,
        mutating: false,
        items,
        total: Math.max(0, state.total - (state.items.length - items.length)),
      };
    }

    return {
      ...state,
      mutating: false,
      items: shipment ? state.items.map((item) => (item.id === shipment.id ? shipment : item)) : state.items,
    };
  }),
  on(mutateAdminShipmentFailure, (state, { error }) => ({ ...state, mutating: false, mutationError: error })),
  on(clearAdminShipmentsError, (state) => ({ ...state, mutationError: null })),
);

// ---- Selectors ----

export const selectAdminShipmentsState = createFeatureSelector<AdminShipmentsState>('adminShipments');
export const selectAdminShipmentsParams = createSelector(selectAdminShipmentsState, (state) => state.params);
export const selectAdminShipments = createSelector(selectAdminShipmentsState, (state) => state.items);
export const selectAdminShipmentsTotal = createSelector(selectAdminShipmentsState, (state) => state.total);
export const selectAdminShipmentsLoading = createSelector(selectAdminShipmentsState, (state) => state.loading);
export const selectAdminShipmentsError = createSelector(selectAdminShipmentsState, (state) => state.error);
export const selectAdminShipmentsSummary = createSelector(selectAdminShipmentsState, (state) => state.summary);
export const selectShipmentCarriers = createSelector(selectAdminShipmentsState, (state) => state.carriers);
export const selectAdminShipmentsMutating = createSelector(selectAdminShipmentsState, (state) => state.mutating);
export const selectAdminShipmentsMutationError = createSelector(
  selectAdminShipmentsState,
  (state) => state.mutationError,
);

// ---- Effects ----

function runAdminShipmentMutation(
  service: AdminShipmentsService,
  mutation: AdminShipmentMutation,
): Observable<Shipment | null> {
  switch (mutation.kind) {
    case 'create':
      return service.create({ ...(mutation.dto ?? {}), requestIds: mutation.requestIds });
    case 'update':
      return service.update(mutation.id, mutation.dto);
    case 'addRequests':
      return service.addRequests(mutation.id, { requestIds: mutation.requestIds });
    case 'removeRequest':
      return service.removeRequest(mutation.id, mutation.requestId);
    case 'ship':
      return service.ship(mutation.id, mutation.dto);
    case 'deliver':
      return service.deliver(mutation.id);
    case 'carrierCost':
      return service.setCarrierCost(mutation.id, mutation.dto);
    case 'delete':
      return service.delete(mutation.id).pipe(map(() => null));
  }
}

export const loadAdminShipments$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShipmentsService)) =>
    actions$.pipe(
      ofType(loadAdminShipments),
      switchMap(({ params }) =>
        service.list(params).pipe(
          map((page) => loadAdminShipmentsSuccess({ page })),
          catchError((error) => of(loadAdminShipmentsFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminShipmentsSummary$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShipmentsService)) =>
    actions$.pipe(
      ofType(loadAdminShipmentsSummary, mutateAdminShipmentSuccess),
      switchMap(() =>
        service.summary().pipe(
          map((summary) => loadAdminShipmentsSummarySuccess({ summary })),
          catchError(() => of({ type: '[Admin Shipments] Load Summary Ignored' })),
        ),
      ),
    ),
  { functional: true },
);

export const loadShipmentCarriers$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShipmentsService)) =>
    actions$.pipe(
      ofType(loadShipmentCarriers),
      switchMap(() =>
        service.listCarriers().pipe(
          map((carriers) => loadShipmentCarriersSuccess({ carriers })),
          catchError((error) => of(loadShipmentCarriersFailure({ error: normalizeInventoryError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const mutateAdminShipment$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminShipmentsService)) =>
    actions$.pipe(
      ofType(mutateAdminShipment),
      concatMap(({ mutation }) =>
        runAdminShipmentMutation(service, mutation).pipe(
          map((shipment) =>
            mutateAdminShipmentSuccess({
              kind: mutation.kind,
              id: shipment?.id ?? ('id' in mutation ? mutation.id : null),
              shipment,
            }),
          ),
          catchError((error) =>
            of(mutateAdminShipmentFailure({ kind: mutation.kind, error: normalizeInventoryError(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** After an action the list reloads with the last query (rows change status, leave a filter or disappear). */
export const reloadAdminShipmentsAfterMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(mutateAdminShipmentSuccess),
      withLatestFrom(store.select(selectAdminShipmentsParams)),
      map(([, params]) => loadAdminShipments({ params: params ?? undefined })),
    ),
  { functional: true },
);

// ---- Facade ----

@Injectable({
  providedIn: 'root',
})
export class AdminShipmentsFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly shipments$ = this.store.select(selectAdminShipments);
  readonly total$ = this.store.select(selectAdminShipmentsTotal);
  readonly loading$ = this.store.select(selectAdminShipmentsLoading);
  readonly error$ = this.store.select(selectAdminShipmentsError);
  readonly summary$ = this.store.select(selectAdminShipmentsSummary);
  readonly carriers$ = this.store.select(selectShipmentCarriers);
  readonly mutating$ = this.store.select(selectAdminShipmentsMutating);
  readonly mutationError$ = this.store.select(selectAdminShipmentsMutationError);
  /** Emits when a change finished successfully. */
  readonly mutated$ = this.actions$.pipe(ofType(mutateAdminShipmentSuccess));

  load(params?: ShipmentsListParams): void {
    this.store.dispatch(loadAdminShipments({ params }));
  }

  loadSummary(): void {
    this.store.dispatch(loadAdminShipmentsSummary());
  }

  loadCarriers(): void {
    this.store.dispatch(loadShipmentCarriers());
  }

  mutate(mutation: AdminShipmentMutation): void {
    this.store.dispatch(mutateAdminShipment({ mutation }));
  }

  clearError(): void {
    this.store.dispatch(clearAdminShipmentsError());
  }
}
