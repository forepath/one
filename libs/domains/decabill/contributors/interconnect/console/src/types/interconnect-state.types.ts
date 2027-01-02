import type {
  InterconnectMutation,
  InterconnectMutationResult,
  InterconnectMutationType,
} from './interconnect-mutations.types';
import type {
  InterconnectChange,
  InterconnectNetworkDetail,
  InterconnectNetworkList,
  InterconnectNetworkSection,
  InterconnectPeering,
  InterconnectPolicy,
  InterconnectRouting,
  InterconnectServiceOverview,
} from './interconnect.types';

/** Query of the admin network list (across customers). */
export interface InterconnectAdminNetworkQuery {
  userId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

/** Section responses of the network detail tabs. */
export interface InterconnectSectionData {
  policy: InterconnectPolicy;
  routing: InterconnectRouting;
  peerings: InterconnectPeering[];
  history: InterconnectChange[];
}

/** Where a write comes from: the networks pages (page admin mode) or the service tab (tab admin mode). */
export type InterconnectMutationContext = 'network' | 'service';

export interface InterconnectSections {
  policy: InterconnectPolicy | null;
  routing: InterconnectRouting | null;
  peerings: InterconnectPeering[] | null;
  history: InterconnectChange[] | null;
}

export interface InterconnectServiceState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  overview: InterconnectServiceOverview | null;
  loading: boolean;
  error: string | null;
}

export interface InterconnectState {
  /** Admin endpoints for the networks pages (list + detail). */
  adminMode: boolean;
  query: InterconnectAdminNetworkQuery;
  list: InterconnectNetworkList | null;
  listLoading: boolean;
  listError: string | null;
  networkId: string | null;
  detail: InterconnectNetworkDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  sections: InterconnectSections;
  sectionLoading: Record<InterconnectNetworkSection, boolean>;
  sectionErrors: Partial<Record<InterconnectNetworkSection, string>>;
  service: InterconnectServiceState;
  /** Write in flight (one at a time). */
  pending: InterconnectMutationType | null;
  pendingContext: InterconnectMutationContext | null;
  /** Error of the last write (toast). */
  actionError: string | null;
  /** Result of the last successful write (toast, token dialog, external config dialog, navigation). */
  lastResult: { mutation: InterconnectMutation; result: InterconnectMutationResult } | null;
}
