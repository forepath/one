export interface InterconnectAuditAction {
  /** `network`, `member`, `link`, `subnet`, `policy`, `routing`, `bgp_peer`, `peering`, `service`. */
  resourceType: string;
  action: string;
  resourceId: string;
  networkId?: string | null;
  subscriptionId?: string | null;
  itemId?: string | null;
  status?: 'failed';
  /** Non-secret extra context (ids, counts, prefixes). */
  context?: Record<string, unknown>;
}

/** Webhook / in-app events of Interconnect (ids, names and statuses only; never keys, tokens or pre-shared keys). */
export type InterconnectEventType =
  | 'interconnect_network.created'
  | 'interconnect_network.updated'
  | 'interconnect_network.deleted'
  | 'interconnect_member.joined'
  | 'interconnect_member.left'
  | 'interconnect_member.failed'
  | 'interconnect_link.up'
  | 'interconnect_link.down'
  | 'interconnect_peering.requested'
  | 'interconnect_peering.accepted'
  | 'interconnect_peering.revoked';

export interface InterconnectNetworkEventData {
  networkId: string;
  name: string;
}

export interface InterconnectMemberEventData {
  networkId: string;
  memberId: string;
  kind: 'server' | 'external';
  subscriptionId?: string | null;
  itemId?: string | null;
  errorMessage?: string | null;
}

export interface InterconnectLinkEventData {
  networkId: string;
  linkId: string;
  memberAId: string;
  memberBId: string;
  interfaceName: string;
  transport: string;
  subscriptionId?: string | null;
  itemId?: string | null;
}

/** Only the names of the networks. The other side sees nothing else of a network. */
export type InterconnectPeeringEmail = { networkName: string; peerNetworkName: string | null };

export interface InterconnectPeeringEventData {
  peeringId: string;
  networkId: string;
  peerNetworkId?: string | null;
}
