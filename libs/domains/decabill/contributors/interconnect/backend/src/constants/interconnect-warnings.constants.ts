import type { InterconnectWarningCode } from '../types/interconnect-warnings.types';

/**
 * Structured warnings of the Interconnect responses (network detail, service overview, external device configuration)
 * and of the desired host state: a stable `code` the consoles localize, `params` (ids, CIDRs, transports only) and the
 * English `message` as fallback for clients without a text for the code.
 */

export const INTERCONNECT_WARNING_CODES = [
  'INTERCONNECT_EXTERNAL_WITHOUT_HUB',
  'INTERCONNECT_WIREGUARD_UNAVAILABLE',
  'INTERCONNECT_FOREIGN_FRR_CONFIG',
  'INTERCONNECT_FRR_PENDING',
  'INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS',
  'INTERCONNECT_PSK_LOST',
  'INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS',
  'INTERCONNECT_NETWORK_MISSING',
  'INTERCONNECT_PEER_MISSING',
  'INTERCONNECT_PEER_KEY_UNKNOWN',
  'INTERCONNECT_SERVER_KEY_UNKNOWN',
  'INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING',
  'INTERCONNECT_PEERING_PREFIX_REJECTED',
  'INTERCONNECT_ENDPOINT_PIN_STALE',
  'INTERCONNECT_SUBNET_UNREACHABLE',
  'INTERCONNECT_SUBNET_REJECTED',
] as const;

/** `{name}` stands for a parameter. */
export const INTERCONNECT_WARNING_MESSAGES: Record<InterconnectWarningCode, string> = {
  INTERCONNECT_EXTERNAL_WITHOUT_HUB: 'External members need a hub or gateway server to connect to',
  INTERCONNECT_WIREGUARD_UNAVAILABLE:
    'WireGuard is not available on this server (kernel module); WireGuard links stay down, use GRE or VXLAN links',
  INTERCONNECT_FOREIGN_FRR_CONFIG:
    'The server has an FRR configuration that Decabill did not write: dynamic routing is off on this server',
  INTERCONNECT_FRR_PENDING: 'Dynamic routing waits for FRR on this server',
  INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS:
    'The server is a member of more than one network with dynamic routing; only the first one is used',
  INTERCONNECT_PSK_LOST: 'Link {linkId}: the pre-shared key is gone; rotate it with the external device',
  INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS:
    'Link {linkId}: {cidr} contains the peer endpoint and is not routed through the link',
  INTERCONNECT_NETWORK_MISSING: 'Member {memberId}: network missing',
  INTERCONNECT_PEER_MISSING: 'Link {linkId}: peer member missing',
  INTERCONNECT_PEER_KEY_UNKNOWN: 'Link {linkId}: peer public key not known yet',
  INTERCONNECT_SERVER_KEY_UNKNOWN: 'Link {linkId}: server public key not known yet',
  INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING: 'Link {linkId}: {transport} needs both underlay endpoints',
  INTERCONNECT_PEERING_PREFIX_REJECTED:
    'Peering {peeringId}: {cidr} overlaps {conflict} on this server and is not routed',
  INTERCONNECT_ENDPOINT_PIN_STALE:
    'Link {linkId}: the pinned endpoint {address} is no longer detected on the server; the endpoint is chosen automatically',
  INTERCONNECT_SUBNET_UNREACHABLE:
    'The server announces {cidr} but has no connection to it: traffic to this subnet is lost',
  INTERCONNECT_SUBNET_REJECTED: 'The announced subnet {cidr} overlaps {conflict} on this server and is not routed',
};
