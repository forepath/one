import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import type {
  InterconnectLink,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
  InterconnectSubnet,
} from './interconnect.types';

export type ExternalKeyMode = 'generate' | 'paste';

/** Badge of a state: localized label, tone and icon. */
export interface InterconnectBadge {
  label: string;
  tone: FpcBadgeTone;
  icon: string;
}

export type InterconnectDetailTab = 'members' | 'links' | 'subnets' | 'policy' | 'routing' | 'peerings' | 'history';

/** Row of the links table: the link with the names of both ends. */
export interface InterconnectLinkRow extends InterconnectLink {
  endA: string;
  endB: string;
}

/** Row of the subnets table: the subnet with the name of the announcing member. */
export interface InterconnectSubnetRow extends InterconnectSubnet {
  memberName: string;
}

/** Editable policy row (strings for the form controls). */
export interface InterconnectPolicyRow {
  action: 'allow' | 'deny';
  protocol: InterconnectPolicyProtocol;
  port: string;
  sourceKind: InterconnectPolicyEndpointKind;
  sourceRef: string;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string;
  comment: string;
}

/**
 * WireGuard keys of external devices, made in the browser with the native WebCrypto X25519 implementation: the private
 * key never leaves the browser (only the public key is sent), pre-shared keys are random 32 bytes (sent once, never
 * stored by Decabill). Keys are base64 of 32 bytes, like `wg genkey` / `wg pubkey` / `wg genpsk`.
 */

export interface WireguardKeyPair {
  privateKey: string;
  publicKey: string;
}
