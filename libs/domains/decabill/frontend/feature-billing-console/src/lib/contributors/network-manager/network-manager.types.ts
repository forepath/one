/** Console copies of the Network Manager API types (`/network-manager`). */

export type NetworkFirewallBackend = 'ufw' | 'firewalld' | 'nftables';
export type NetworkFamily = 'ipv4' | 'ipv6';
export type NetworkRuleAction = 'allow' | 'deny' | 'reject';
export type NetworkRuleProtocol = 'tcp' | 'udp' | 'icmp' | 'any';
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
  direction: 'in';
  action: NetworkRuleAction | 'limit';
  protocol: NetworkRuleProtocol;
  port: string | null;
  source: string | null;
  family: NetworkFamily | 'both';
  comment: string | null;
  raw: string;
  missing: boolean;
  /** False while the firewall is off: stored, takes effect when it is enabled. */
  inEffect: boolean;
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
}

export interface NetworkInterface {
  name: string;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  primary: boolean;
  addresses: NetworkAddress[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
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
  networkStack: string[];
  primaryInterface: string | null;
  interfaces: NetworkInterface[];
  routes: NetworkRoute[];
  policyRules: NetworkPolicyRule[];
  forwarding: { ipv4: boolean; ipv6: boolean };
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
  | { type: 'setLinkState'; interface: string; state: 'up' | 'down' };

/** Entry of the left list. */
export type NetworkManagerViewType =
  | 'firewall'
  | 'ports'
  | 'interface'
  | 'routes'
  | 'policy'
  | 'forwarding'
  | 'history';

export interface NetworkManagerViewRef {
  type: NetworkManagerViewType;
  /** Interface name (interface views only). */
  id?: string;
}
