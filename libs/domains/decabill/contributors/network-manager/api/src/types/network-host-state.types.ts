import type { NetworkFirewallBackend } from './network-firewall-rule.types';

export interface DetectedAddress {
  address: string;
  prefixLength: number;
  family: 'ipv4' | 'ipv6';
  scope: string;
  dynamic: boolean;
}

/** Kind of an interface (from `ip -d link`; `physical` = an Ethernet device without a link kind). */
export type NetworkInterfaceKind =
  | 'loopback'
  | 'physical'
  | 'bond'
  | 'vlan'
  | 'bridge'
  | 'dummy'
  | 'veth'
  | 'macvlan'
  | 'wireguard'
  | 'vxlan'
  | 'gretap'
  | 'ip6gretap'
  | 'gre'
  | 'ip6gre'
  | 'ipip'
  | 'sit'
  | 'tun'
  | 'tap'
  | 'other';

/** Bond options as the kernel reports them. */
export interface DetectedBondInfo {
  mode: string | null;
  miimon: number | null;
  primary: string | null;
  lacpRate: string | null;
  xmitHashPolicy: string | null;
}

/** Link details of `ip -j -d link show`. */
export interface DetectedLink {
  name: string;
  kind: NetworkInterfaceKind;
  /** Bond (or bridge) the interface is enslaved to. */
  master: string | null;
  /** Lower interface of a VLAN (`link`). */
  parent: string | null;
  vlanId: number | null;
  bond: DetectedBondInfo | null;
}

export interface DetectedInterface {
  name: string;
  /** From the link details (absent when they were not collected). */
  kind?: NetworkInterfaceKind;
  master?: string | null;
  parent?: string | null;
  vlanId?: number | null;
  bond?: DetectedBondInfo | null;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  addresses: DetectedAddress[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
}

export interface DetectedRoute {
  destination: string;
  gateway: string | null;
  device: string | null;
  metric: number | null;
  protocol: string | null;
  scope: string | null;
  family: 'ipv4' | 'ipv6';
}

export interface DetectedPolicyRule {
  priority: number | null;
  selector: string;
  table: string;
  family: 'ipv4' | 'ipv6';
}

export interface DetectedListeningPort {
  protocol: 'tcp' | 'udp';
  port: number;
  address: string;
  process: string | null;
  /** Reachable from outside (not bound to loopback). */
  public: boolean;
}

export interface DetectedFirewallBackend {
  name: NetworkFirewallBackend | 'iptables';
  installed: boolean;
  active: boolean;
  /** iptables only: `nf_tables` or `legacy`. */
  detail: string | null;
}

export interface UfwStatusRule {
  number: number;
  to: string;
  action: string;
  direction: string;
  from: string;
  comment: string | null;
  v6: boolean;
}

export interface UfwAddedRule {
  /** The `ufw …` line as ufw prints it. */
  line: string;
  action: string;
  port: string | null;
  protocol: 'tcp' | 'udp' | 'gre' | 'esp' | 'any';
  source: string | null;
  comment: string | null;
  /** `ufw route …` (forward rule). */
  route: boolean;
  /** `in on <if>` / `out on <if>` (ufw writes wildcards with `+`; returned as `*`). */
  inInterface: string | null;
  outInterface: string | null;
  destination: string | null;
}

export interface FirewalldZoneInfo {
  zone: string | null;
  target: string | null;
  /** Interfaces bound to the zone (empty for policies). */
  interfaces: string[];
  services: string[];
  ports: string[];
  richRules: string[];
  masquerade: boolean;
}

/** A private subnet the server is attached to (provider private network, VLAN, ...): the underlay of private links. */
export interface DetectedPrivateNetwork {
  interface: string;
  /** Subnet (`10.0.0.0/16`): the route of the interface that covers the address, else the address prefix. */
  cidr: string;
  /** Address of the server in the subnet; null for a subnet reached only through a route of the interface. */
  address: string | null;
  family: 'ipv4' | 'ipv6';
  source: 'address' | 'route';
  /** The provider reported this address as the server's private IP. */
  providerMatch: boolean;
}

/** An address of the server that services can bind to (for modules that publish ports on one address). */
export interface BindableAddress {
  address: string;
  family: 'ipv4' | 'ipv6';
  interface: string;
  interfaceKind: NetworkInterfaceKind | null;
  /** RFC 1918, CGNAT or ULA. */
  private: boolean;
  /** On the interface of the default route (the server's main uplink). */
  primary: boolean;
}

/** Everything the detection script reports, parsed. */
export interface NetworkHostState {
  os: string | null;
  toolingInstalled: boolean;
  interfaces: DetectedInterface[];
  routes: DetectedRoute[];
  policyRules: DetectedPolicyRule[];
  listeningPorts: DetectedListeningPort[];
  sshPorts: number[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  networkStack: string[];
  backends: DetectedFirewallBackend[];
  activeBackend: NetworkFirewallBackend | null;
  defaultBackend: NetworkFirewallBackend;
  ufwRules: UfwStatusRule[];
  /** Rules of an inactive ufw (`ufw show added`). */
  ufwAdded: UfwAddedRule[];
  ufwDefaultIncoming: string | null;
  firewalld: FirewalldZoneInfo | null;
  /** Permanent configuration of a firewalld that is not running (`firewall-offline-cmd --list-all`). */
  firewalldOffline: FirewalldZoneInfo | null;
  /** Decabill zone and policies of firewalld (runtime while it runs, else permanent). */
  firewalldDecabill: {
    zone: FirewalldZoneInfo | null;
    forwardPolicy: FirewalldZoneInfo | null;
    reversePolicy: FirewalldZoneInfo | null;
  };
  /** Decabill rule ids in firewall.nft (also while the table is not loaded). */
  nftFileRuleIds: string[];
  nftDecabillRuleIds: string[];
  nftTableText: string;
  nftTables: string[];
  dockerDetected: boolean;
  primaryInterface: string | null;
  pendingChangeIds: string[];
  rolledBackChangeIds: string[];
  confirmedChangeIds: string[];
  /**
   * Private subnets the server is attached to (see {@link classifyPrivateNetworks}); without the provider's private IP
   * here, the module API adds it ({@link withProviderPrivateIp}).
   */
  privateNetworks: DetectedPrivateNetwork[];
}
