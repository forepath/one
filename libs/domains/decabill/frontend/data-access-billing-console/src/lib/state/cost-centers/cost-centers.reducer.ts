import { createReducer, on } from '@ngrx/store';

import {
  type CostCenterMutationKind,
  type CostCenterRequest,
  type CostCenterResourceKey,
  type CostCenterResourceMap,
  clearCostCenterMutation,
  clearCostCenterResource,
  loadCostCenterResource,
  loadCostCenterResourceFailure,
  loadCostCenterResourceSuccess,
  runCostCenterMutation,
  runCostCenterMutationFailure,
  runCostCenterMutationSuccess,
  setCostCenterViewTenant,
} from './cost-centers.actions';

/** One resource slice: the last response of its request. */
export interface CostCenterResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  loaded: boolean;
}

export type CostCenterResources = { [K in CostCenterResourceKey]?: CostCenterResource<CostCenterResourceMap[K]> };

export interface CostCentersState {
  /** `null` = own tenant; a tenant id or `all` (global views only). */
  viewTenantId: string | null;
  resources: CostCenterResources;
  /** Last request per resource (re-run after mutations and tenant switches). */
  requests: { [K in CostCenterResourceKey]?: CostCenterRequest };
  mutating: boolean;
  mutationKind: CostCenterMutationKind | null;
  mutationError: string | null;
  lastMutation: { kind: CostCenterMutationKind; result: unknown } | null;
}

export const initialCostCentersState: CostCentersState = {
  viewTenantId: null,
  resources: {},
  requests: {},
  mutating: false,
  mutationKind: null,
  mutationError: null,
  lastMutation: null,
};

/** Single-record resources: a request for another record starts empty (no stale data of the previous one). */
const DETAIL_RESOURCES: readonly CostCenterResourceKey[] = ['detail', 'allocationPreview'];
const FIGURES: readonly CostCenterResourceKey[] = ['list', 'summary', 'statistics', 'bookings', 'detail'];

/** Resources to re-request after a successful mutation (only those loaded before). */
export const COST_CENTER_MUTATION_RELOADS: Record<CostCenterMutationKind, readonly CostCenterResourceKey[]> = {
  create: ['list', 'options', 'summary'],
  update: ['list', 'options', 'detail', 'summary', 'allocationKeys'],
  delete: ['list', 'options', 'summary'],
  saveBudget: ['detail', 'list', 'statistics'],
  deleteBudget: ['detail', 'list', 'statistics'],
  setAssignment: ['assignmentTargets', 'assignmentCoverage', 'detail', 'list'],
  reallocate: FIGURES,
  reverseReallocation: FIGURES,
  sync: FIGURES,
  rebuild: FIGURES,
  saveAllocationKey: ['allocationKeys', 'summary'],
  deleteAllocationKey: ['allocationKeys', 'summary'],
  runAllocation: [...FIGURES, 'allocationKeys', 'allocationRuns', 'allocationPreview'],
  reverseAllocationRun: [...FIGURES, 'allocationKeys', 'allocationRuns', 'allocationPreview'],
};

function emptyResource<T>(): CostCenterResource<T> {
  return { data: null, loading: false, error: null, loaded: false };
}

function sameRequest(a: CostCenterRequest | undefined, b: CostCenterRequest): boolean {
  return a !== undefined && JSON.stringify(a) === JSON.stringify(b);
}

function patchResource(
  state: CostCentersState,
  key: CostCenterResourceKey,
  patch: Partial<CostCenterResource<unknown>>,
): CostCenterResources {
  const current = (state.resources[key] as CostCenterResource<unknown> | undefined) ?? emptyResource();

  return { ...state.resources, [key]: { ...current, ...patch } };
}

export const costCentersReducer = createReducer(
  initialCostCentersState,
  on(loadCostCenterResource, (state, { request, silent }) => {
    const key = request.key;
    const stale = DETAIL_RESOURCES.includes(key) && !sameRequest(state.requests[key], request);
    const patch: Partial<CostCenterResource<unknown>> = silent ? {} : { loading: true, error: null };

    return {
      ...state,
      requests: { ...state.requests, [key]: request },
      resources: patchResource(state, key, stale ? { ...patch, data: null, loaded: false } : patch),
    };
  }),
  on(loadCostCenterResourceSuccess, (state, { key, data }) => ({
    ...state,
    resources: patchResource(state, key, { data, loading: false, error: null, loaded: true }),
  })),
  on(loadCostCenterResourceFailure, (state, { key, error }) => ({
    ...state,
    resources: patchResource(state, key, { loading: false, error, loaded: true }),
  })),
  on(clearCostCenterResource, (state, { key }) => {
    const resources = { ...state.resources };
    const requests = { ...state.requests };

    delete resources[key];
    delete requests[key];

    return { ...state, resources, requests };
  }),
  on(setCostCenterViewTenant, (state, { viewTenantId }) => ({
    ...state,
    viewTenantId: viewTenantId?.trim() || null,
  })),
  on(runCostCenterMutation, (state, { mutation }) => ({
    ...state,
    mutating: true,
    mutationKind: mutation.kind,
    mutationError: null,
  })),
  on(runCostCenterMutationSuccess, (state, { kind, result }) => ({
    ...state,
    mutating: false,
    mutationError: null,
    lastMutation: { kind, result },
  })),
  on(runCostCenterMutationFailure, (state, { kind, error }) => ({
    ...state,
    mutating: false,
    mutationKind: kind,
    mutationError: error,
  })),
  on(clearCostCenterMutation, (state) => ({
    ...state,
    mutationKind: null,
    mutationError: null,
    lastMutation: null,
  })),
);
