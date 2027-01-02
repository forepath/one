/** Console copies of the Network Manager API types (`/network-manager`). */
import type { NetworkIpsMode, NetworkIpsStatus } from './network-presets.types';

export type NetworkFirewallBackend = 'ufw' | 'firewalld' | 'nftables';
export type NetworkFamily = 'ipv4' | 'ipv6';
export type NetworkRuleAction = 'allow' | 'deny' | 'reject';
export type NetworkRuleProtocol = 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';
export type NetworkRuleChain = 'input' | 'forward';

/** Add-on module that created and manages a row (not removable here). */
export interface NetworkRowOwner {
  module: string;
  label: string;
}
export type NetworkChangeStatus = 'pending' | 'applied' | 'rollback_pending' | 'rolled_back' | 'failed';

export interface NetworkFirewallBackendInfo {
  name: NetworkFirewallBackend | 'iptables';
  installed: boolean;
  active: boolean;
  detail: string | null;
}

export interface NetworkFirewallRule {
  id: string;
  managed: boolean;
  protected: boolean;
  backend: NetworkFirewallBackend;
  direction: 'in' | 'forward';
  chain: NetworkRuleChain;
  action: NetworkRuleAction | 'limit';
  protocol: NetworkRuleProtocol;
  port: string | null;
  source: string | null;
  destination: string | null;
  /** Incoming interface; a trailing `*` is a prefix wildcard (`dic-*`). */
  inInterface: string | null;
  outInterface: string | null;
  family: NetworkFamily | 'both';
  comment: string | null;
  raw: string;
  missing: boolean;
  /** False while the firewall is off: stored, takes effect when it is enabled. */
  inEffect: boolean;
  /** The rule comes from a preset (switched or detached there, not removable here). */
  preset?: { assignmentId: string; presetId: string; name: string; ruleId: string } | null;
  owner: NetworkRowOwner | null;
}

export interface NetworkAddress {
  address: string;
  prefixLength: number;
  family: NetworkFamily;
  scope: string;
  dynamic: boolean;
  managed: boolean;
  entryId: string | null;
  protected: boolean;
  owner: NetworkRowOwner | null;
}

/** Created by the system / provider / other tools (read-only) or by the Network Manager (manageable). */
export type NetworkInterfaceOrigin = 'system' | 'decabill';

export interface NetworkInterface {
  name: string;
  /** `physical`, `bond`, `vlan`, `bridge`, `dummy`, `wireguard`, `vxlan`, `gretap`, ... */
  kind?: string;
  origin?: NetworkInterfaceOrigin;
  /** Bond (or bridge) the interface is a member of. */
  master?: string | null;
  vlanId?: number | null;
  parent?: string | null;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  primary: boolean;
  /** Module that manages the interface (e.g. Interconnect links `dic-*`). */
  owner: NetworkRowOwner | null;
  addresses: NetworkAddress[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
}

export type NetworkBondMode =
  | 'balance-rr'
  | 'active-backup'
  | 'balance-xor'
  | 'broadcast'
  | '802.3ad'
  | 'balance-tlb'
  | 'balance-alb';
export type NetworkBondLacpRate = 'slow' | 'fast';
export type NetworkBondHashPolicy = 'layer2' | 'layer2+3' | 'layer3+4' | 'encap2+3' | 'encap3+4';

/** A bond of the server: system-provided (read-only) or created by the Network Manager. */
export interface NetworkBond {
  name: string;
  origin: NetworkInterfaceOrigin;
  entryId: string | null;
  mode: string | null;
  members: string[];
  miimon: number | null;
  primary: string | null;
  lacpRate: string | null;
  xmitHashPolicy: string | null;
  mtu: number | null;
  status: 'present' | 'missing';
  state: string | null;
}

/** A VLAN of the server: system-provided (read-only) or created by the Network Manager. */
export interface NetworkVlan {
  name: string;
  origin: NetworkInterfaceOrigin;
  entryId: string | null;
  parent: string | null;
  vlanId: number | null;
  mtu: number | null;
  /** `waiting_parent`: the parent (e.g. a tunnel) does not exist yet; the VLAN is created once it is up. */
  status: 'present' | 'waiting_parent' | 'parent_unsupported' | 'missing';
  state: string | null;
}

export interface NetworkBondInput {
  name: string;
  mode: NetworkBondMode;
  members: string[];
  miimon?: number;
  primary?: string;
  lacpRate?: NetworkBondLacpRate;
  xmitHashPolicy?: NetworkBondHashPolicy;
  mtu?: number;
}

/** Bond update: the name stays; empty strings / null clear an option. */
export interface NetworkBondUpdateInput {
  mode: NetworkBondMode;
  members: string[];
  miimon: number;
  primary: string | null;
  lacpRate: NetworkBondLacpRate | '';
  xmitHashPolicy: NetworkBondHashPolicy | '';
  mtu: number | null;
}

export interface NetworkVlanInput {
  parent: string;
  vlanId: number;
  name?: string;
  mtu?: number;
}

export interface NetworkVlanUpdateInput {
  vlanId: number;
  name?: string;
  mtu: number | null;
}

export interface NetworkRoute {
  destination: string;
  gateway: string | null;
  device: string | null;
  metric: number | null;
  protocol: string | null;
  family: NetworkFamily;
  managed: boolean;
  entryId: string | null;
  owner: NetworkRowOwner | null;
}

export interface NetworkPolicyRule {
  priority: number | null;
  selector: string;
  table: string;
  family: NetworkFamily;
}

export interface NetworkMasquerade {
  id: string;
  interface: string;
  source: string;
  family: NetworkFamily;
  owner: NetworkRowOwner | null;
}

export interface NetworkListeningPort {
  protocol: 'tcp' | 'udp';
  port: number;
  address: string;
  process: string | null;
  public: boolean;
}

export interface NetworkChange {
  id: string;
  kind: string;
  status: NetworkChangeStatus;
  details: Record<string, unknown>;
  error: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

export interface NetworkManagerOverview {
  collectedAt: string;
  toolingInstalled: boolean;
  toolingBusy: boolean;
  readOnly: boolean;
  rollbackSeconds: number;
  sshPorts: number[];
  agentPort: number;
  protectedPorts: number[];
  dockerDetected: boolean;
  os: string | null;
  firewall: {
    active: NetworkFirewallBackend | null;
    /** Backend whose rules are listed and managed (also while the firewall is off); null without firewall tooling. */
    rulesBackend: NetworkFirewallBackend | null;
    defaultBackend: NetworkFirewallBackend;
    backends: NetworkFirewallBackendInfo[];
    defaultIncomingPolicy: string | null;
    rules: NetworkFirewallRule[];
    nftTables: string[];
  };
  /** IDS / IPS of the service as stored (the details are loaded with the view). */
  ips?: { status: NetworkIpsStatus; mode: NetworkIpsMode };
  networkStack: string[];
  primaryInterface: string | null;
  interfaces: NetworkInterface[];
  /** Bonds and VLANs (system and Network Manager ones). */
  bonds?: NetworkBond[];
  vlans?: NetworkVlan[];
  routes: NetworkRoute[];
  policyRules: NetworkPolicyRule[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  /** Module that needs forwarding of a family (cannot be switched off). */
  forwardingOwners?: { ipv4: NetworkRowOwner | null; ipv6: NetworkRowOwner | null };
  masquerades: NetworkMasquerade[];
  listeningPorts: NetworkListeningPort[];
  changes: NetworkChange[];
}

export interface NetworkChangeResult {
  changeId: string;
  status: NetworkChangeStatus;
}

export interface NetworkFirewallRuleInput {
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port?: string;
  source?: string;
  family?: NetworkFamily | 'both';
  comment?: string;
  /** Exact name of a detected interface (input rules). */
  inInterface?: string;
  destination?: string;
}

export interface NetworkRouteInput {
  destination: string;
  gateway?: string;
  interface?: string;
  metric?: number;
}

/** One write of the tab (each is a commit-confirm change on the server). */
export type NetworkChangeRequest =
  | { type: 'enableFirewall'; ports: Array<{ port: number; protocol: 'tcp' | 'udp' }> }
  | { type: 'disableFirewall' }
  | { type: 'createRule'; rule: NetworkFirewallRuleInput }
  | { type: 'deleteRule'; ruleId: string }
  | { type: 'addAddress'; interface: string; address: string }
  | { type: 'removeAddress'; entryId: string }
  | { type: 'addRoute'; route: NetworkRouteInput }
  | { type: 'removeRoute'; entryId: string }
  | { type: 'setForwarding'; family: NetworkFamily; enabled: boolean }
  | { type: 'addMasquerade'; interface: string; source: string }
  | { type: 'removeMasquerade'; entryId: string }
  | { type: 'setLinkState'; interface: string; state: 'up' | 'down' }
  | { type: 'createBond'; bond: NetworkBondInput }
  | { type: 'updateBond'; entryId: string; bond: NetworkBondUpdateInput }
  | { type: 'deleteBond'; entryId: string }
  | { type: 'createVlan'; vlan: NetworkVlanInput }
  | { type: 'updateVlan'; entryId: string; vlan: NetworkVlanUpdateInput }
  | { type: 'deleteVlan'; entryId: string };

/** Entry of the left list. */
export type NetworkManagerViewType =
  | 'firewall'
  | 'ports'
  | 'ips'
  | 'ips-blocked'
  | 'ips-allowlist'
  | 'interface'
  | 'links'
  | 'routes'
  | 'policy'
  | 'forwarding'
  | 'history';

export interface NetworkManagerViewRef {
  type: NetworkManagerViewType;
  /** Interface name (interface views only). */
  id?: string;
}
