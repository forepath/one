/** Console copies of the Interconnect API types (`contributor/addon/interconnect`, `.../items/:itemId/interconnect`). */

export type InterconnectTransport = 'wireguard' | 'gre' | 'gretap' | 'vxlan';
export type InterconnectNetworkMode = 'static' | 'dynamic';
export type InterconnectPolicyDefault = 'allow' | 'deny';
export type InterconnectMemberKind = 'server' | 'external';
export type InterconnectMemberRole = 'member' | 'hub' | 'gateway';
export type InterconnectMemberStatus = 'waiting' | 'joining' | 'active' | 'failed' | 'leaving' | 'unreachable';
export type InterconnectSyncStatus = 'in_sync' | 'pending' | 'failed';
export type InterconnectUnderlay = 'private' | 'public';
export type InterconnectLinkStatus = 'pending' | 'up' | 'down' | 'unknown';
export type InterconnectSubnetSource = 'manual' | 'detected';
export type InterconnectPolicyAction = 'allow' | 'deny';
export type InterconnectPolicyProtocol = 'any' | 'tcp' | 'udp' | 'icmp';
export type InterconnectPolicyEndpointKind = 'any' | 'member' | 'subnet' | 'cidr';
export type InterconnectPeeringStatus = 'pending' | 'active' | 'revoked' | 'expired';
export type InterconnectChangeStatus = 'pending' | 'applied' | 'failed' | 'rolled_back';
export type InterconnectReadiness = 'ready' | 'pending' | 'failed';

export interface InterconnectLimits {
  maxNetworks: number;
  maxMembersPerNetwork: number;
  maxExternalMembersPerNetwork: number;
  maxLinksPerMember: number;
  maxSubnetsPerMember: number;
  maxPeeringsPerNetwork: number;
  dynamicRoutingEnabled: boolean;
  peeringEnabled: boolean;
}

export interface InterconnectNetwork {
  id: string;
  userId: string;
  name: string;
  description: string;
  ipv4Cidr: string;
  ipv6Cidr: string | null;
  mode: InterconnectNetworkMode;
  defaultTransport: InterconnectTransport;
  mtu: number | null;
  defaultPolicy: InterconnectPolicyDefault;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  memberCount: number;
  externalMemberCount: number;
  linkCount: number;
  linksUp: number;
  peeringCount: number;
  /** Nothing can be changed by the customer. */
  readOnly: boolean;
  /** No service of the customer has Interconnect yet: only the network itself can be changed. */
  serviceRequired?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Customer list (with limits); the admin list has only `items` and `total`. */
export interface InterconnectNetworkList {
  items: InterconnectNetwork[];
  total: number;
  readOnly?: boolean;
  serviceRequired?: boolean;
  limits?: InterconnectLimits;
}

export interface InterconnectMember {
  id: string;
  networkId: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  name: string;
  subscriptionId: string | null;
  itemId: string | null;
  ipv4Address: string;
  ipv6Address: string | null;
  publicKey: string | null;
  endpointHost: string | null;
  listenPort: number | null;
  status: InterconnectMemberStatus;
  syncStatus: InterconnectSyncStatus;
  error: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface InterconnectLink {
  id: string;
  networkId: string;
  peeringId: string | null;
  /** Null on a peering link for the other customer's end (hidden from this side). */
  memberAId: string | null;
  memberBId: string | null;
  transport: InterconnectTransport;
  transportPinned: boolean;
  underlay: InterconnectUnderlay;
  underlayPinned: boolean;
  endpointA: string | null;
  endpointB: string | null;
  /** Underlay address pinned for side A / B (null: automatic; null for the other customer's end of a peering link). */
  endpointPinA: string | null;
  endpointPinB: string | null;
  portA: number | null;
  portB: number | null;
  interfaceName: string;
  vni: number | null;
  pskEnabled: boolean;
  unencrypted: boolean;
  status: InterconnectLinkStatus;
  lastHandshakeAt: string | null;
  rxBytes: number;
  txBytes: number;
  lastCollectedAt: string | null;
  /** Peering link seen from the accepting side: managed by the inviting side. */
  readOnly: boolean;
}

export interface InterconnectSubnet {
  id: string;
  networkId: string;
  memberId: string;
  cidr: string;
  metric: number;
  source: InterconnectSubnetSource;
  createdAt: string;
}

export interface InterconnectNetworkDetail extends InterconnectNetwork {
  members: InterconnectMember[];
  links: InterconnectLink[];
  subnets: InterconnectSubnet[];
  warnings: InterconnectWarning[];
}

export interface InterconnectPolicyRule {
  action: InterconnectPolicyAction;
  protocol: InterconnectPolicyProtocol;
  port: string | null;
  sourceKind: InterconnectPolicyEndpointKind;
  sourceRef: string | null;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string | null;
  comment: string;
}

/** Add-on that runs on the network: its members cannot leave, and its ports stay open between them. */
export interface InterconnectNetworkUse {
  module: string;
  label: string;
  memberIds: string[];
  ports: string[];
}

export interface InterconnectPolicy {
  defaultPolicy: InterconnectPolicyDefault;
  rules: InterconnectPolicyRule[];
  uses?: InterconnectNetworkUse[];
}

export interface InterconnectBgpPeer {
  id: string;
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  passwordSet: boolean;
  bfd: boolean;
  description: string;
}

export interface InterconnectRouting {
  mode: InterconnectNetworkMode;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  dynamicRoutingEnabled: boolean;
  bgpPeers: InterconnectBgpPeer[];
}

export interface InterconnectPeering {
  id: string;
  status: InterconnectPeeringStatus;
  side: 'a' | 'b';
  networkId: string;
  gatewayMemberId: string | null;
  prefixes: string[];
  /** This side's prefix proposal awaiting the other side's confirmation. */
  pendingPrefixes: string[] | null;
  /** The other side: network name, shared prefixes and its proposal awaiting this side's confirmation. */
  remote: { networkName: string; prefixes: string[]; pendingPrefixes: string[] | null } | null;
  expiresAt: string | null;
  linkId: string | null;
  createdAt: string;
}

/** Created invitation: the token is shown once (only its hash is stored). */
export interface InterconnectPeeringInvitation extends InterconnectPeering {
  token: string;
}

export interface InterconnectExternalPeer {
  memberId: string;
  linkId: string;
  publicKey: string;
  endpoint: string | null;
  allowedIps: string[];
  pskEnabled: boolean;
  keepalive: number;
}

/** Configuration parts of an external device, never with a private key. */
export interface InterconnectExternalConfig {
  memberId: string;
  networkId: string;
  addresses: string[];
  mtu: number;
  peers: InterconnectExternalPeer[];
  warnings: InterconnectWarning[];
}

export interface InterconnectExternalMemberResult {
  member: InterconnectMember;
  config: InterconnectExternalConfig;
}

export interface InterconnectChange {
  id: string;
  networkId: string | null;
  memberId: string | null;
  kind: string;
  status: InterconnectChangeStatus;
  details: Record<string, unknown>;
  error: string | null;
  asAdmin: boolean;
  createdAt: string;
}

/** An underlay address a link end can be pinned to (public address or address in a detected private network). */
export interface InterconnectEndpointCandidate {
  address: string;
  family: 'ipv4' | 'ipv6';
  kind: 'public' | 'private';
  interface: string | null;
  cidr: string | null;
}

/** Endpoint candidates per link end (empty for external devices and the other end of a peering link). */
export interface InterconnectLinkEndpointCandidates {
  a: InterconnectEndpointCandidate[];
  b: InterconnectEndpointCandidate[];
}

export interface InterconnectSubnetCandidate {
  interface: string;
  cidr: string;
  address: string | null;
  family: 'ipv4' | 'ipv6';
  providerMatch: boolean;
}

export interface InterconnectServiceMembership {
  member: InterconnectMember;
  network: { id: string; name: string; ipv4Cidr: string; ipv6Cidr: string | null; mode: InterconnectNetworkMode };
}

export interface InterconnectServiceOverview {
  subscriptionId: string;
  itemId: string;
  toolingInstalled: boolean;
  toolingBusy: boolean;
  networkManagerReadiness: InterconnectReadiness;
  publicKey: string | null;
  wireguardAvailable: boolean;
  frrInstalled: boolean;
  dockerDetected: boolean;
  readOnly: boolean;
  memberships: InterconnectServiceMembership[];
  links: InterconnectLink[];
  lastCollectedAt: string | null;
  lastReconciledAt: string | null;
  error: string | null;
  warnings: InterconnectWarning[];
}

/** A service of the user that runs the Interconnect add-on (can join a network). */
/** Structured warning of the API (`code` localized by the console, `message` = English fallback). */
export interface InterconnectWarning {
  code: string;
  params?: Record<string, string | number>;
  message: string;
}

/** A service that can join a network (`GET …/interconnect/services`). */
export interface InterconnectJoinableService {
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string;
  hostname: string | null;
  name: string | null;
  planName: string | null;
  providerReference?: string;
  osImage?: string;
  suspended: boolean;
  /** Networks the service is a member of already. */
  memberships: string[];
  /** Picker label (added by the console): name or hostname with the subscription number. */
  label: string;
}

// ---- requests ----

export interface InterconnectNetworkInput {
  name?: string;
  description?: string;
  defaultTransport?: InterconnectTransport;
  defaultPolicy?: InterconnectPolicyDefault;
  mtu?: number | null;
  ipv4Cidr?: string;
  ipv6?: boolean;
}

export interface InterconnectExternalMemberInput {
  name: string;
  publicKey: string;
  role?: 'member';
  endpointHost?: string;
  listenPort?: number;
  pskEnabled?: boolean;
  presharedKey?: string;
}

export interface InterconnectPolicyRuleInput {
  action: InterconnectPolicyAction;
  protocol?: InterconnectPolicyProtocol;
  port?: string;
  sourceKind?: InterconnectPolicyEndpointKind;
  sourceRef?: string;
  destinationKind?: InterconnectPolicyEndpointKind;
  destinationRef?: string;
  comment?: string;
}

export interface InterconnectBgpPeerInput {
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  bfd?: boolean;
  description?: string;
  password?: string;
}

/** Sections of the network detail that are loaded on their own (per tab). */
export type InterconnectNetworkSection = 'policy' | 'routing' | 'peerings' | 'history';

/** One write against the Interconnect API (network-scoped requests carry the network id). */
export type InterconnectMutation =
  | { type: 'createNetwork'; input: InterconnectNetworkInput }
  | { type: 'updateNetwork'; networkId: string; input: InterconnectNetworkInput }
  | { type: 'deleteNetwork'; networkId: string }
  | {
      type: 'addServerMember';
      networkId: string;
      subscriptionId: string;
      itemId: string;
      name?: string;
      role?: InterconnectMemberRole;
    }
  | { type: 'addExternalMember'; networkId: string; input: InterconnectExternalMemberInput }
  | { type: 'updateMember'; networkId: string; memberId: string; name?: string; role?: InterconnectMemberRole }
  | { type: 'removeMember'; networkId: string; memberId: string }
  | {
      type: 'updateLink';
      networkId: string;
      linkId: string;
      transport?: InterconnectTransport | null;
      underlay?: InterconnectUnderlay | null;
      pskEnabled?: boolean;
      /** Pinned underlay address of side A / B; null chooses automatically. */
      endpointA?: string | null;
      endpointB?: string | null;
    }
  | { type: 'rotatePsk'; networkId: string; linkId: string; presharedKey?: string }
  | {
      type: 'addSubnet';
      networkId: string;
      memberId: string;
      cidr: string;
      metric?: number;
      source?: InterconnectSubnetSource;
    }
  | { type: 'updateSubnet'; networkId: string; subnetId: string; metric: number }
  | { type: 'removeSubnet'; networkId: string; subnetId: string }
  | {
      type: 'replacePolicy';
      networkId: string;
      defaultPolicy?: InterconnectPolicyDefault;
      rules: InterconnectPolicyRuleInput[];
    }
  | { type: 'updateRouting'; networkId: string; mode?: InterconnectNetworkMode; ospfArea?: string; bfd?: boolean }
  | { type: 'addBgpPeer'; networkId: string; input: InterconnectBgpPeerInput }
  | {
      type: 'updateBgpPeer';
      networkId: string;
      peerId: string;
      bfd?: boolean;
      description?: string;
      password?: string;
    }
  | { type: 'removeBgpPeer'; networkId: string; peerId: string }
  | { type: 'createPeering'; networkId: string; gatewayMemberId: string; prefixes: string[] }
  | {
      type: 'acceptPeering';
      networkId: string;
      token: string;
      gatewayMemberId: string;
      prefixes: string[];
    }
  | { type: 'updatePeering'; networkId: string; peeringId: string; prefixes: string[] }
  | { type: 'confirmPeeringPrefixes'; networkId: string; peeringId: string }
  | { type: 'rejectPeeringPrefixes'; networkId: string; peeringId: string }
  | { type: 'revokePeering'; networkId: string; peeringId: string }
  | { type: 'serviceRefresh' }
  | { type: 'serviceRetry' };

export type InterconnectMutationType = InterconnectMutation['type'];
