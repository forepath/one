import { createFeatureSelector, createSelector } from '@ngrx/store';

import { INTERCONNECT_LOOKUPS_FEATURE_KEY } from '../../constants/interconnect-lookups.constants';
import type { InterconnectLookupsState } from '../../types/interconnect-lookups.types';

export const selectInterconnectLookupsState = createFeatureSelector<InterconnectLookupsState>(
  INTERCONNECT_LOOKUPS_FEATURE_KEY,
);

export const selectInterconnectLookups = createSelector(selectInterconnectLookupsState, (state) => state.lookups);
export const selectInterconnectNetworksLookup = createSelector(
  selectInterconnectLookups,
  (lookups) => lookups.networks,
);
export const selectInterconnectServicesLookup = createSelector(
  selectInterconnectLookups,
  (lookups) => lookups.services,
);
export const selectInterconnectSubnetsLookup = createSelector(selectInterconnectLookups, (lookups) => lookups.subnets);
export const selectInterconnectEndpointsLookup = createSelector(
  selectInterconnectLookups,
  (lookups) => lookups.endpoints,
);
export const selectInterconnectDeviceConfigLookup = createSelector(
  selectInterconnectLookups,
  (lookups) => lookups.deviceConfig,
);
export const selectInterconnectOwnerEmails = createSelector(
  selectInterconnectLookupsState,
  (state) => state.ownerEmails,
);
