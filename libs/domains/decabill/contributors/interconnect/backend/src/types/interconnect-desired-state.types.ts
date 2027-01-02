import type {
  InterconnectMemberKind,
  InterconnectMemberRole,
  InterconnectMemberStatus,
  InterconnectNetworkMode,
  InterconnectPeeringStatus,
  InterconnectPolicyDefault,
  InterconnectTransport,
  InterconnectUnderlay,
} from './interconnect-model.types';
import type { InterconnectPolicyRuleSpec } from './interconnect-validation.types';

/**
 * Desired host state of one server (all its memberships): the mesh links with their parameters, overlay addresses,
 * routes, the mesh policy, the FRR input (dynamic mode) and the openings the Network Manager has to own. Pure: computed
 * from database rows only, so the reconciler can diff it against the detected host state.
 */

export interface DesiredNetwork {
  id: string;
  ipv4Cidr: string;
  ipv6Cidr: string | null;
  mode: InterconnectNetworkMode;
  defaultPolicy: InterconnectPolicyDefault;
  mtu: number | null;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
}

export interface DesiredMember {
  id: string;
  networkId: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  itemId: string | null;
  ipv4Address: string;
  ipv6Address: string | null;
  publicKey: string | null;
  status: InterconnectMemberStatus;
}

export interface DesiredLink {
  id: string;
  networkId: string;
  peeringId: string | null;
  memberAId: string;
  memberBId: string;
  transport: InterconnectTransport;
  underlay: InterconnectUnderlay;
  endpointA: string | null;
  endpointB: string | null;
  portA: number | null;
  portB: number | null;
  interfaceName: string;
  vni: number | null;
  greKey: number | null;
  pskEnabled: boolean;
  /** Smallest underlay MTU (from the underlay choice; null: unknown). */
  underlayMtu?: number | null;
}

export interface DesiredSubnet {
  id: string;
  networkId: string;
  memberId: string;
  cidr: string;
  metric: number;
  /** Host interface of a detected subnet (gateways forward between it and the mesh). */
  interface?: string | null;
}

export interface DesiredPolicyRule extends InterconnectPolicyRuleSpec {
  networkId: string;
}

/** What another add-on runs between members of a network (see InterconnectNetworkUseEntity). */
export interface DesiredNetworkUse {
  networkId: string;
  moduleKey: string;
  memberIds: readonly string[];
  ports: readonly { protocol: 'tcp' | 'udp'; portFrom: number; portTo: number }[];
}

export interface DesiredPeering {
  id: string;
  networkAId: string;
  networkBId: string | null;
  gatewayAMemberId: string | null;
  gatewayBMemberId: string | null;
  prefixesA: readonly string[];
  prefixesB: readonly string[];
  linkId: string | null;
  status: InterconnectPeeringStatus;
}

export interface DesiredBgpPeer {
  id: string;
  networkId: string;
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  bfd: boolean;
  passwordSet: boolean;
  description: string;
}

export interface HostDesiredStateInput {
  /** The server (subscription item) the state is computed for. */
  itemId: string;
  /** Networks of the host's memberships and of the peer networks of active peerings. */
  networks: readonly DesiredNetwork[];
  /** Members of those networks (other hosts included). */
  members: readonly DesiredMember[];
  links: readonly DesiredLink[];
  subnets: readonly DesiredSubnet[];
  policyRules: readonly DesiredPolicyRule[];
  networkUses?: readonly DesiredNetworkUse[];
  peerings?: readonly DesiredPeering[];
  bgpPeers?: readonly DesiredBgpPeer[];
  /**
   * Underlay of the host: public addresses, networks of the primary interface and detected private networks (never
   * routed into the mesh, rejected by FRR; imported peering prefixes overlapping them are dropped).
   */
  underlayPrefixes?: readonly string[];
  /** firewalld has no interface wildcard: own one opening per interface instead of `dic-*`. */
  exactInterfaceOpenings?: boolean;
  /** Docker runs on the host (its FORWARD policy drops routed traffic): mesh traffic is accepted in DOCKER-USER. */
  dockerDetected?: boolean;
}
