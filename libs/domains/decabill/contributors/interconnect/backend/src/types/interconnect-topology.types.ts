import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';

import type {
  InterconnectMemberKind,
  InterconnectMemberRole,
  InterconnectMemberStatus,
  InterconnectUnderlay,
} from './interconnect-model.types';

/** Result of a topology sync: links created / removed / changed and the servers whose host state changed. */
export interface InterconnectTopologyChange {
  created: InterconnectLinkEntity[];
  removed: InterconnectLinkEntity[];
  updated: InterconnectLinkEntity[];
  /** Server items with a changed host state (both ends of every touched link). */
  itemIds: string[];
}

export interface HostUsage {
  interfaces: Set<string>;
  /** Ports used on the host of the first / second member. */
  portsA: number[];
  portsB: number[];
  vnis: Set<number>;
  greKeys: Set<number>;
}

/**
 * Pure topology of a network: which members get a link (full mesh, hub and spoke, external devices to hubs and
 * gateways), which underlay a link uses (private network when both ends share one) and the link MTU.
 */

export interface TopologyMember {
  id: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  status?: InterconnectMemberStatus;
}

/** A link between two members; `memberAId` < `memberBId` (stable pair order). */
export interface DesiredLinkPair {
  memberAId: string;
  memberBId: string;
}

/** Private network of a host (Network Manager detection: provider private IP / RFC1918 / ULA on other interfaces). */
export interface UnderlayPrivateNetwork {
  /**
   * The provider confirms this private network (its private IP of the server). Only confirmed networks are chosen
   * automatically: a shared subnet alone does not prove the servers can reach each other (e.g. local VLANs, dummies).
   * Unconfirmed networks stay available for a manual endpoint pin.
   */
  providerMatch?: boolean;
  /** Address of the host in the network. */
  address: string;
  /** The network (e.g. a provider private network `10.0.0.0/16`). */
  cidr: string;
  interface: string;
  mtu?: number | null;
}

export interface UnderlayEndpointInfo {
  kind: InterconnectMemberKind;
  publicIpv4?: string | null;
  publicIpv6?: string | null;
  /** MTU of the public interface (null: 1500 assumed). */
  publicMtu?: number | null;
  privateNetworks?: readonly UnderlayPrivateNetwork[];
  /** External members: fixed endpoint (host name or address) or null (roaming, connects to the servers). */
  endpointHost?: string | null;
}

export interface UnderlayChoice {
  underlay: InterconnectUnderlay;
  family: 'ipv4' | 'ipv6';
  endpointA: string | null;
  endpointB: string | null;
  /** Interfaces carrying the link on each server end (private underlay). */
  interfaceA: string | null;
  interfaceB: string | null;
  /** Smallest MTU of the underlay interfaces (null: unknown). */
  underlayMtu: number | null;
  /** Pinned ends whose address is no longer detected on the server (ignored, chosen automatically). */
  stalePins?: ('a' | 'b')[];
}

/** Underlay addresses the customer pinned per link end (null / undefined: automatic). */
export interface UnderlayEndpointPins {
  a?: string | null;
  b?: string | null;
}

/** An underlay address a server end can use (public address or address in a detected private network). */
export interface UnderlayEndpointCandidate {
  address: string;
  family: 'ipv4' | 'ipv6';
  kind: 'public' | 'private';
  interface: string | null;
  cidr: string | null;
  mtu?: number | null;
}

/** Pre-shared key generations of a link (both ends applied up to `pskAppliedA/B`). */
export interface LinkPskGenerations {
  pskEnabled: boolean;
  pskGeneration: number;
  pskAppliedA: number;
  pskAppliedB: number;
}
