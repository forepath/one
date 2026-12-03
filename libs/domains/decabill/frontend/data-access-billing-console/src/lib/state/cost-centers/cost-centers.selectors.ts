import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import type { CostCenterResourceKey, CostCenterResourceMap } from './cost-centers.actions';
import type { CostCenterResource, CostCentersState } from './cost-centers.reducer';

export const selectCostCentersState = createFeatureSelector<CostCentersState>('costCenters');

export const selectCostCenterViewTenantId = createSelector(selectCostCentersState, (state) => state.viewTenantId);
export const selectCostCenterResources = createSelector(selectCostCentersState, (state) => state.resources);
export const selectCostCenterMutating = createSelector(selectCostCentersState, (state) => state.mutating);
export const selectCostCenterMutationKind = createSelector(selectCostCentersState, (state) => state.mutationKind);
export const selectCostCenterMutationError = createSelector(selectCostCentersState, (state) => state.mutationError);
export const selectCostCenterLastMutation = createSelector(selectCostCentersState, (state) => state.lastMutation);

const EMPTY_RESOURCE: CostCenterResource<never> = Object.freeze({
  data: null,
  loading: false,
  error: null,
  loaded: false,
}) as CostCenterResource<never>;
const resourceSelectors = new Map<CostCenterResourceKey, MemoizedSelector<object, CostCenterResource<unknown>>>();

/** Memoized selector of one resource slice (an empty slice until first requested). */
export function selectCostCenterResource<K extends CostCenterResourceKey>(
  key: K,
): MemoizedSelector<object, CostCenterResource<CostCenterResourceMap[K]>> {
  let selector = resourceSelectors.get(key);

  if (!selector) {
    selector = createSelector(
      selectCostCenterResources,
      (resources) => (resources[key] as CostCenterResource<unknown> | undefined) ?? EMPTY_RESOURCE,
    );
    resourceSelectors.set(key, selector);
  }

  return selector as MemoizedSelector<object, CostCenterResource<CostCenterResourceMap[K]>>;
}
