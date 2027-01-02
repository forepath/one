import type { NetworkFamily } from '@decabill/network-manager-api';

import type {
  InterconnectPolicyAction,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
} from './interconnect-model.types';

export interface CidrRange {
  family: NetworkFamily;
  /** First and last address of the network (inclusive). */
  start: bigint;
  end: bigint;
  prefixLength: number;
  /** Normalized network (`a.b.c.0/24`). */
  cidr: string;
}

export type OverlayConflictKind = 'host_address' | 'host_route' | 'network' | 'underlay';

export interface OverlayConflict {
  kind: OverlayConflictKind;
  /** The conflicting range. */
  cidr: string;
  /** Network id (kind `network`) or interface / host label. */
  ref: string | null;
}

export interface InterconnectPolicyRuleSpec {
  action: InterconnectPolicyAction;
  protocol: InterconnectPolicyProtocol;
  portFrom: number | null;
  portTo: number | null;
  sourceKind: InterconnectPolicyEndpointKind;
  /** Member id, subnet id or normalized CIDR; null for `any`. */
  sourceRef: string | null;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string | null;
  comment: string;
}

export interface InterconnectPolicyRuleInput {
  action?: unknown;
  protocol?: unknown;
  port?: unknown;
  sourceKind?: unknown;
  sourceRef?: unknown;
  destinationKind?: unknown;
  destinationRef?: unknown;
  comment?: unknown;
}
