import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import type { VehicleResourceKey, VehicleResourceMap } from './vehicles.actions';
import type { VehicleResource, VehiclesState } from './vehicles.reducer';

export const selectVehiclesState = createFeatureSelector<VehiclesState>('vehicles');

export const selectVehicleViewTenantId = createSelector(selectVehiclesState, (state) => state.viewTenantId);
export const selectVehicleResources = createSelector(selectVehiclesState, (state) => state.resources);
export const selectVehicleMutating = createSelector(selectVehiclesState, (state) => state.mutating);
export const selectVehicleMutationKind = createSelector(selectVehiclesState, (state) => state.mutationKind);
export const selectVehicleMutationError = createSelector(selectVehiclesState, (state) => state.mutationError);
export const selectVehicleLastMutation = createSelector(selectVehiclesState, (state) => state.lastMutation);

const EMPTY_RESOURCE: VehicleResource<never> = Object.freeze({
  data: null,
  loading: false,
  error: null,
  loaded: false,
}) as VehicleResource<never>;
const resourceSelectors = new Map<VehicleResourceKey, MemoizedSelector<object, VehicleResource<unknown>>>();

/** Memoized selector of one resource slice (an empty slice until first requested). */
export function selectVehicleResource<K extends VehicleResourceKey>(
  key: K,
): MemoizedSelector<object, VehicleResource<VehicleResourceMap[K]>> {
  let selector = resourceSelectors.get(key);

  if (!selector) {
    selector = createSelector(
      selectVehicleResources,
      (resources) => (resources[key] as VehicleResource<unknown> | undefined) ?? EMPTY_RESOURCE,
    );
    resourceSelectors.set(key, selector);
  }

  return selector as MemoizedSelector<object, VehicleResource<VehicleResourceMap[K]>>;
}
