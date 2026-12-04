import { createAction, props } from '@ngrx/store';

import type {
  CostCenterAllocationKey,
  CostCenterAllocationKeyInput,
  CostCenterAllocationPreview,
  CostCenterAllocationRunsPage,
  CostCenterAssignmentCoverage,
  CostCenterAssignmentInput,
  CostCenterAssignmentTargetsPage,
  CostCenterAssignmentTargetsParams,
  CostCenterBookingsPage,
  CostCenterBookingsParams,
  CostCenterBudgetInput,
  CostCenterDetail,
  CostCenterInput,
  CostCenterListItem,
  CostCenterListParams,
  CostCenterRange,
  CostCenterReallocationInput,
  CostCenterStatistics,
  CostCenterStatisticsParams,
  CostCenterSummary,
} from '../../types/cost-centers.types';

/** Data of every cost accounting resource (one slice each, keyed by the request kind). */
export interface CostCenterResourceMap {
  list: CostCenterListItem[];
  /** All cost centers of the viewed tenant (pickers, labels). */
  options: CostCenterListItem[];
  summary: CostCenterSummary;
  statistics: CostCenterStatistics;
  detail: CostCenterDetail;
  bookings: CostCenterBookingsPage;
  assignmentTargets: CostCenterAssignmentTargetsPage;
  assignmentCoverage: CostCenterAssignmentCoverage[];
  allocationKeys: CostCenterAllocationKey[];
  allocationRuns: CostCenterAllocationRunsPage;
  allocationPreview: CostCenterAllocationPreview;
}

export type CostCenterResourceKey = keyof CostCenterResourceMap;

/** One read request; `key` names the resource slice it fills. */
export type CostCenterRequest =
  | { key: 'list'; params: CostCenterListParams }
  | { key: 'options' }
  | { key: 'summary'; range: CostCenterRange }
  | { key: 'statistics'; params: CostCenterStatisticsParams }
  | { key: 'detail'; id: string }
  | { key: 'bookings'; params: CostCenterBookingsParams }
  | { key: 'assignmentTargets'; params: CostCenterAssignmentTargetsParams }
  | { key: 'assignmentCoverage' }
  | { key: 'allocationKeys' }
  | { key: 'allocationRuns'; keyId?: string; limit?: number; offset?: number }
  | { key: 'allocationPreview'; keyId: string; period: string };

/** Writes; `kind` drives which resources reload afterwards. */
export type CostCenterMutation =
  | { kind: 'create'; dto: CostCenterInput }
  | { kind: 'update'; id: string; dto: CostCenterInput }
  | { kind: 'delete'; id: string }
  | { kind: 'saveBudget'; id: string; year: number; dto: CostCenterBudgetInput }
  | { kind: 'deleteBudget'; id: string; year: number }
  | { kind: 'setAssignment'; dto: CostCenterAssignmentInput }
  | { kind: 'reallocate'; dto: CostCenterReallocationInput }
  | { kind: 'reverseReallocation'; groupId: string }
  | { kind: 'sync' }
  | { kind: 'rebuild'; range: CostCenterRange }
  | { kind: 'saveAllocationKey'; id?: string; dto: CostCenterAllocationKeyInput }
  | { kind: 'deleteAllocationKey'; id: string }
  | { kind: 'runAllocation'; keyId: string; period: string }
  | { kind: 'reverseAllocationRun'; id: string };

export type CostCenterMutationKind = CostCenterMutation['kind'];

// ---- Reads ----

export const loadCostCenterResource = createAction(
  '[Cost Centers] Load Resource',
  props<{ request: CostCenterRequest; silent?: boolean }>(),
);
export const loadCostCenterResourceSuccess = createAction(
  '[Cost Centers] Load Resource Success',
  props<{ key: CostCenterResourceKey; data: unknown }>(),
);
export const loadCostCenterResourceFailure = createAction(
  '[Cost Centers] Load Resource Failure',
  props<{ key: CostCenterResourceKey; error: string }>(),
);
export const clearCostCenterResource = createAction(
  '[Cost Centers] Clear Resource',
  props<{ key: CostCenterResourceKey }>(),
);

/** Viewed tenant (`null` = own tenant, `all` = every tenant, read-only). */
export const setCostCenterViewTenant = createAction(
  '[Cost Centers] Set View Tenant',
  props<{ viewTenantId: string | null }>(),
);

/** Re-requests the last request of the given (loaded) resources. */
export const reloadCostCenterResources = createAction(
  '[Cost Centers] Reload Resources',
  props<{ keys: readonly CostCenterResourceKey[] }>(),
);

// ---- Writes ----

export const runCostCenterMutation = createAction(
  '[Cost Centers] Run Mutation',
  props<{ mutation: CostCenterMutation }>(),
);
export const runCostCenterMutationSuccess = createAction(
  '[Cost Centers] Run Mutation Success',
  props<{ kind: CostCenterMutationKind; result: unknown }>(),
);
export const runCostCenterMutationFailure = createAction(
  '[Cost Centers] Run Mutation Failure',
  props<{ kind: CostCenterMutationKind; error: string }>(),
);
export const clearCostCenterMutation = createAction('[Cost Centers] Clear Mutation');
