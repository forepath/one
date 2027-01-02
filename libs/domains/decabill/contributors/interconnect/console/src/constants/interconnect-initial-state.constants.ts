import type {
  InterconnectSections,
  InterconnectServiceState,
  InterconnectState,
} from '../types/interconnect-state.types';
import type { InterconnectNetworkSection } from '../types/interconnect.types';

/** Members joining, links coming up, tooling installing: reload until they settled (like the Network Manager). */
export const INTERCONNECT_POLL_MS = 15_000;

export const EMPTY_SECTIONS: InterconnectSections = { policy: null, routing: null, peerings: null, history: null };
export const IDLE_SECTIONS: Record<InterconnectNetworkSection, boolean> = {
  policy: false,
  routing: false,
  peerings: false,
  history: false,
};
export const INITIAL_INTERCONNECT_SERVICE: InterconnectServiceState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  overview: null,
  loading: false,
  error: null,
};

export const INITIAL_INTERCONNECT: InterconnectState = {
  adminMode: false,
  query: {},
  list: null,
  listLoading: false,
  listError: null,
  networkId: null,
  detail: null,
  detailLoading: false,
  detailError: null,
  sections: EMPTY_SECTIONS,
  sectionLoading: IDLE_SECTIONS,
  sectionErrors: {},
  service: INITIAL_INTERCONNECT_SERVICE,
  pending: null,
  pendingContext: null,
  actionError: null,
  lastResult: null,
};
