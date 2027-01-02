import type {
  InterconnectExternalConfig,
  InterconnectJoinableService,
  InterconnectLinkEndpointCandidates,
  InterconnectNetworkList,
  InterconnectSubnetCandidate,
} from './interconnect.types';

/** What a dialog asks for when it opens. */
export interface InterconnectLookupResults {
  networks: InterconnectNetworkList;
  services: InterconnectJoinableService[];
  subnets: InterconnectSubnetCandidate[];
  endpoints: InterconnectLinkEndpointCandidates;
  deviceConfig: InterconnectExternalConfig;
}

export type InterconnectLookupKind = keyof InterconnectLookupResults;
export type InterconnectLookupResult = InterconnectLookupResults[InterconnectLookupKind];

export type InterconnectLookupRequest =
  /** Networks of the customer that a server can join. */
  | { kind: 'networks' }
  /** Services that can join a network. Admins name the owner of the network. */
  | { kind: 'services'; adminMode: boolean; userId?: string }
  /** Networks that were detected on a server. */
  | { kind: 'subnets'; networkId: string; memberId: string; adminMode: boolean }
  /** Addresses that the two ends of a link can use. */
  | { kind: 'endpoints'; networkId: string; linkId: string; adminMode: boolean }
  /** Configuration of an external device, without private keys. */
  | { kind: 'deviceConfig'; networkId: string; memberId: string; adminMode: boolean };

export interface InterconnectLookup<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

export type InterconnectLookups = {
  [Kind in InterconnectLookupKind]: InterconnectLookup<InterconnectLookupResults[Kind]>;
};

export interface InterconnectLookupsState {
  lookups: InterconnectLookups;
  /** Email addresses of network owners by user id, for the list of the administration. */
  ownerEmails: Readonly<Record<string, string>>;
}
