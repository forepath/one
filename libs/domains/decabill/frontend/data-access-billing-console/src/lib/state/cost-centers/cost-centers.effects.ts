import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, concatMap, filter, from, groupBy, map, mergeMap, of, switchMap, withLatestFrom } from 'rxjs';
import type { Observable } from 'rxjs';

import { AdminCostCentersService } from '../../services/admin-cost-centers.service';

import {
  type CostCenterMutation,
  type CostCenterRequest,
  type CostCenterResourceKey,
  loadCostCenterResource,
  loadCostCenterResourceFailure,
  loadCostCenterResourceSuccess,
  reloadCostCenterResources,
  runCostCenterMutation,
  runCostCenterMutationFailure,
  runCostCenterMutationSuccess,
  setCostCenterViewTenant,
} from './cost-centers.actions';
import { COST_CENTER_MUTATION_RELOADS } from './cost-centers.reducer';
import { selectCostCentersState, selectCostCenterViewTenantId } from './cost-centers.selectors';

export function normalizeCostCenterError(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: { message?: unknown } }).error;
    const message = body?.message;

    if (Array.isArray(message)) return message.join(', ');

    if (typeof message === 'string') return message;
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return 'An unexpected error occurred';
}

/** The API call of one read request (every resource follows the viewed tenant). */
export function costCenterRequest$(
  service: AdminCostCentersService,
  request: CostCenterRequest,
  viewTenantId: string | null,
): Observable<unknown> {
  const tenant = viewTenantId ?? undefined;

  switch (request.key) {
    case 'list':
      return service.list(request.params, tenant);
    case 'options':
      return service.list({}, tenant);
    case 'summary':
      return service.summary(request.range, tenant);
    case 'statistics':
      return service.statistics(request.params, tenant);
    case 'detail':
      return service.get(request.id, tenant);
    case 'bookings':
      return service.listBookings(request.params, tenant);
    case 'assignmentTargets':
      return service.listAssignmentTargets(request.params, tenant);
    case 'assignmentCoverage':
      return service.assignmentCoverage(tenant);
    case 'allocationKeys':
      return service.listAllocationKeys(tenant);
    case 'allocationRuns':
      return service.listAllocationRuns({ keyId: request.keyId, limit: request.limit, offset: request.offset }, tenant);
    case 'allocationPreview':
      return service.previewAllocation(request.keyId, request.period, tenant);
  }
}

/** The API call of one mutation (writes go to the viewed tenant). */
export function costCenterMutation$(
  service: AdminCostCentersService,
  mutation: CostCenterMutation,
  viewTenantId: string | null,
): Observable<unknown> {
  const tenant = viewTenantId ?? undefined;

  switch (mutation.kind) {
    case 'create':
      return service.create(mutation.dto, tenant);
    case 'update':
      return service.update(mutation.id, mutation.dto, tenant);
    case 'delete':
      return service.delete(mutation.id, tenant);
    case 'saveBudget':
      return service.saveBudget(mutation.id, mutation.year, mutation.dto, tenant);
    case 'deleteBudget':
      return service.deleteBudget(mutation.id, mutation.year, tenant);
    case 'setAssignment':
      return service.setAssignment(mutation.dto, tenant);
    case 'reallocate':
      return service.reallocate(mutation.dto, tenant);
    case 'reverseReallocation':
      return service.reverseReallocation(mutation.groupId, tenant);
    case 'sync':
      return service.sync(tenant);
    case 'rebuild':
      return service.rebuild(mutation.range, tenant);
    case 'saveAllocationKey':
      return mutation.id
        ? service.updateAllocationKey(mutation.id, mutation.dto, tenant)
        : service.createAllocationKey(mutation.dto, tenant);
    case 'deleteAllocationKey':
      return service.deleteAllocationKey(mutation.id, tenant);
    case 'runAllocation':
      return service.runAllocation(mutation.keyId, mutation.period, tenant);
    case 'reverseAllocationRun':
      return service.reverseAllocationRun(mutation.id, tenant);
  }
}

/** One stream per resource: a newer request of a resource cancels its older one. */
export const loadCostCenterResource$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AdminCostCentersService)) =>
    actions$.pipe(
      ofType(loadCostCenterResource),
      withLatestFrom(store.select(selectCostCenterViewTenantId)),
      groupBy(([{ request }]) => request.key),
      mergeMap((group$) =>
        group$.pipe(
          switchMap(([{ request }, viewTenantId]) =>
            costCenterRequest$(service, request, viewTenantId).pipe(
              map((data) => loadCostCenterResourceSuccess({ key: request.key, data })),
              catchError((error) =>
                of(loadCostCenterResourceFailure({ key: request.key, error: normalizeCostCenterError(error) })),
              ),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const runCostCenterMutation$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store), service = inject(AdminCostCentersService)) =>
    actions$.pipe(
      ofType(runCostCenterMutation),
      withLatestFrom(store.select(selectCostCenterViewTenantId)),
      concatMap(([{ mutation }, viewTenantId]) =>
        costCenterMutation$(service, mutation, viewTenantId).pipe(
          mergeMap((result) =>
            from([
              runCostCenterMutationSuccess({ kind: mutation.kind, result: result ?? null }),
              reloadCostCenterResources({ keys: COST_CENTER_MUTATION_RELOADS[mutation.kind] }),
            ]),
          ),
          catchError((error) =>
            of(runCostCenterMutationFailure({ kind: mutation.kind, error: normalizeCostCenterError(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** Re-runs the last request of each given resource that was requested before (silently). */
export const reloadCostCenterResources$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(reloadCostCenterResources),
      withLatestFrom(store.select(selectCostCentersState)),
      mergeMap(([{ keys }, state]) =>
        from(
          keys
            .map((key) => state.requests[key])
            .filter((request): request is CostCenterRequest => Boolean(request))
            .map((request) => loadCostCenterResource({ request, silent: true })),
        ),
      ),
    ),
  { functional: true },
);

/** A tenant switch reloads every resource already on screen (with the loading state). */
export const reloadCostCentersOnTenantChange$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(setCostCenterViewTenant),
      withLatestFrom(store.select(selectCostCentersState)),
      map(([, state]) =>
        (Object.keys(state.requests) as CostCenterResourceKey[])
          .map((key) => state.requests[key])
          .filter((request): request is CostCenterRequest => Boolean(request)),
      ),
      filter((requests) => requests.length > 0),
      mergeMap((requests) => from(requests.map((request) => loadCostCenterResource({ request })))),
    ),
  { functional: true },
);
