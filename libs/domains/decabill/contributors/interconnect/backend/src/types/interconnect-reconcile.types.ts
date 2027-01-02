import type { NetworkOwnedEntryInput, NetworkOwnedRuleInput } from '@decabill/network-manager-api';

import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectSubnetEntity } from '../entities/interconnect-subnet.entity';

import type { HostDesiredState } from './interconnect-host-state.types';

/** Outcome of one host reconciliation. */
export type InterconnectReconcileOutcome =
  /** Host change applied (commit-confirm through the Network Manager pipeline). */
  | 'applied'
  /** Desired state already on the host. */
  | 'in_sync'
  /** The Network Manager is not ready yet (members `waiting`). */
  | 'waiting'
  /** The Interconnect tooling installs (members `joining`). */
  | 'joining'
  /** Suspended or not reachable (members `unreachable` / sync pending). */
  | 'unreachable'
  /** Another change runs on the server; retried shortly. */
  | 'busy'
  | 'failed'
  /** Nothing to do (no live service, add-on inactive). */
  | 'skipped';

export interface InterconnectReconcileOptions {
  actorUserId?: string;
  asAdmin?: boolean;
}

export interface PskDelivery {
  linkId: string;
  side: 'a' | 'b';
  generation: number;
  peerExternal: boolean;
}

export interface DesiredHost {
  /** Subnets the server's own members announce. */
  ownSubnets: InterconnectSubnetEntity[];
  state: HostDesiredState;
  links: InterconnectLinkEntity[];
  members: InterconnectMemberEntity[];
  /** A dynamic network needs FRR, which is not installed yet. */
  needsFrr: boolean;
}

export interface OwnedRowsPlan {
  addRules: NetworkOwnedRuleInput[];
  removeRuleRefs: string[];
  addEntries: NetworkOwnedEntryInput[];
  removeEntryRefs: string[];
  /** Stable keys of the desired rows (part of the host bundle hash). */
  desiredKeys: string[];
  empty: boolean;
}
