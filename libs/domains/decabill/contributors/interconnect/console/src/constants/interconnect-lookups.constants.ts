import type { InterconnectLookup, InterconnectLookupsState } from '../types/interconnect-lookups.types';

/** NgRx feature key of what the dialogs ask for. */
export const INTERCONNECT_LOOKUPS_FEATURE_KEY = 'interconnectLookups';

export const IDLE_LOOKUP: InterconnectLookup<never> = { data: null, loading: false, error: null };

export const INITIAL_INTERCONNECT_LOOKUPS: InterconnectLookupsState = {
  lookups: {
    networks: IDLE_LOOKUP,
    services: IDLE_LOOKUP,
    subnets: IDLE_LOOKUP,
    endpoints: IDLE_LOOKUP,
    deviceConfig: IDLE_LOOKUP,
  },
  ownerEmails: {},
};
