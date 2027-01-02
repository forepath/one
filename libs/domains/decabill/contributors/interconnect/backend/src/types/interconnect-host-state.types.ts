import type {
  InterconnectPolicyDefault,
  InterconnectPolicyProtocol,
  InterconnectTransport,
  InterconnectUnderlay,
} from './interconnect-model.types';
import type { InterconnectWarning } from './interconnect-warnings.types';

export interface HostWireguardPeer {
  publicKey: string;
  /** `address:port` (`[v6]:port`) or null (the peer connects to us). */
  endpoint: string | null;
  allowedIps: string[];
  keepalive: number;
}

export interface HostLinkState {
  linkId: string;
  networkId: string;
  peeringId: string | null;
  /** Local and remote member of the link. */
  memberId: string;
  peerMemberId: string;
  interfaceName: string;
  transport: InterconnectTransport;
  underlay: InterconnectUnderlay;
  mtu: number;
  /** Local UDP port (WireGuard listen port, VXLAN port). */
  listenPort: number | null;
  local: string | null;
  remote: string | null;
  remotePort: number | null;
  vni: number | null;
  greKey: number | null;
  pskEnabled: boolean;
  wireguard: HostWireguardPeer | null;
}

export interface HostAddress {
  interface: string;
  cidr: string;
}

export interface HostRoute {
  destination: string;
  interface: string;
  metric: number;
}

export interface HostPolicyRule {
  action: 'accept' | 'drop';
  protocol: InterconnectPolicyProtocol;
  portFrom: number | null;
  portTo: number | null;
  /** null: any. */
  sources: string[] | null;
  destinations: string[] | null;
  comment: string;
}

/** Ports another add-on uses between members of a network, as far as this host is concerned. */
export interface HostNetworkUse {
  module: string;
  /** IPv4 addresses of the members of the use. */
  members: string[];
  ports: { protocol: 'tcp' | 'udp'; portFrom: number; portTo: number }[];
  /** Mesh interfaces of the network (without those of peerings). */
  interfaces: string[];
  /** The host takes part: the ports are closed for everybody else on all its mesh interfaces. */
  local: boolean;
  /** The host passes on traffic of the network (hub / gateway). */
  forwards: boolean;
}

/** Mesh policy of one network on this host (its `dic-*` interfaces). */
export interface HostPolicyNetwork {
  networkId: string;
  interfaces: string[];
  defaultPolicy: InterconnectPolicyDefault;
  rules: HostPolicyRule[];
  /** Whether the host forwards for this network (hub / gateway / peering gateway). */
  forwards: boolean;
}

/** Peering interface: only `allowedLocal` may be reached from it, only `allowedRemote` through it. */
export interface HostPeeringPolicy {
  peeringId: string;
  interface: string;
  allowedLocal: string[];
  allowedRemote: string[];
}

/** Firewall opening the Network Manager owns for Interconnect (maps onto `NetworkFirewallRuleSpec`). */
export interface InterconnectOwnedRule {
  /** Owner ref (link id, member id or `host`). */
  ref: string;
  chain: 'input' | 'forward';
  action: 'allow';
  protocol: 'udp' | 'gre' | 'any';
  portFrom: number | null;
  portTo: number | null;
  source: string | null;
  family: 'ipv4' | 'ipv6' | 'both';
  inInterface: string | null;
  outInterface: string | null;
  comment: string;
}

export interface InterconnectOwnedEntry {
  ref: string;
  kind: 'forwarding';
  family: 'ipv4' | 'ipv6';
}

export interface HostFrrOspfInterface {
  interface: string;
  cost: number;
}

export interface HostFrrBgpNeighbor {
  id: string;
  address: string;
  asn: number;
  bfd: boolean;
  passwordSet: boolean;
  description: string;
}

export interface HostFrrState {
  networkId: string;
  routerId: string;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  ospfInterfaces: HostFrrOspfInterface[];
  /** Subnets this host announces (redistributed with their metric). */
  announced: { cidr: string; metric: number }[];
  /** Overlay networks (aggregated towards BGP neighbors). */
  overlays: string[];
  bgpNeighbors: HostFrrBgpNeighbor[];
  /** Never accepted or announced: default routes and the underlay. */
  rejectPrefixes: string[];
}

export interface HostDesiredState {
  itemId: string;
  memberIds: string[];
  links: HostLinkState[];
  addresses: HostAddress[];
  routes: HostRoute[];
  /** Uses of other add-ons, ahead of peerings and policies. */
  uses: HostNetworkUse[];
  policy: HostPolicyNetwork[];
  peeringPolicy: HostPeeringPolicy[];
  openings: InterconnectOwnedRule[];
  entries: InterconnectOwnedEntry[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  /** Accept mesh traffic in Docker's DOCKER-USER chain (Docker host with at least one link). */
  dockerForward: boolean;
  frr: HostFrrState | null;
  warnings: InterconnectWarning[];
}

export interface ExternalPeerConfig {
  /** Addresses of the external device's interface (`/32`, `/128`). */
  addresses: string[];
  mtu: number;
  peers: {
    memberId: string;
    linkId: string;
    publicKey: string;
    /** `address:port` of the server end. */
    endpoint: string | null;
    allowedIps: string[];
    pskEnabled: boolean;
    keepalive: number;
  }[];
  warnings: InterconnectWarning[];
}

/** Secrets relayed once in a change (never stored by the backend). */
export interface InterconnectTransitSecrets {
  /** Pre-shared key per interface name (base64, 32 bytes). */
  psks?: Readonly<Record<string, string>>;
  /** BGP password per BGP peer id. */
  bgpPasswords?: Readonly<Record<string, string>>;
}
