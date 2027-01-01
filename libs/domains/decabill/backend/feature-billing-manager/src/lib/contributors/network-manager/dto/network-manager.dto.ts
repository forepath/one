import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import type { NetworkIpsMode } from '../constants/network-ips.constants';
import {
  MAX_NETWORK_BOND_MEMBERS,
  MAX_NETWORK_MTU,
  MIN_NETWORK_MTU,
  NETWORK_BOND_HASH_POLICIES,
  NETWORK_BOND_LACP_RATES,
  NETWORK_BOND_MODES,
  type NetworkBondMode,
  type NetworkFirewallBackend,
} from '../constants/network-manager.constants';
import type { NetworkManagerChangeStatus } from '../entities/network-manager-change.entity';
import type { NetworkIpsStatus } from '../entities/network-manager-ips.entity';

// ---- responses ----

/** Module that owns a row (created through the internal module API): customers and admins cannot remove it. */
export interface NetworkRowOwnerDto {
  /** Module key (`interconnect`). */
  module: string;
  /** Display name (`Interconnect`). */
  label: string;
}

export interface NetworkFirewallBackendDto {
  name: NetworkFirewallBackend | 'iptables';
  installed: boolean;
  active: boolean;
  /** iptables only: `nf_tables` or `legacy`. */
  detail: string | null;
}

export interface NetworkFirewallRuleDto {
  /** Decabill rule id, or `native-<n>` for rules of the host listed read-only. */
  id: string;
  /** Created through Decabill (removable unless protected). */
  managed: boolean;
  /** Keeps SSH or the node agent reachable: cannot be removed. */
  protected: boolean;
  backend: NetworkFirewallBackend;
  /** `in` for input rules, `forward` for routed traffic. */
  direction: 'in' | 'forward';
  chain: 'input' | 'forward';
  action: 'allow' | 'deny' | 'reject' | 'limit';
  protocol: 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';
  /** `80`, `8000-8100` or null (every port). */
  port: string | null;
  source: string | null;
  /** Destination network; null = any. */
  destination: string | null;
  /** Incoming interface (exact name or prefix wildcard `dic-*`); null = any. */
  inInterface: string | null;
  /** Outgoing interface (forward rules); null = any. */
  outInterface: string | null;
  family: 'ipv4' | 'ipv6' | 'both';
  comment: string | null;
  /** Native representation (ufw line, rich rule, nftables statement). */
  raw: string;
  /** Decabill rule not found on the host (removed outside Decabill). */
  missing: boolean;
  /** False while the firewall is off: the rule is stored and takes effect when the firewall is enabled. */
  inEffect: boolean;
  /** Owning module of a managed rule (not removable through the Network Manager); null otherwise. */
  owner: NetworkRowOwnerDto | null;
  /** Preset the rule comes from: it can only be switched off there. Missing for own rules. */
  preset?: { assignmentId: string; presetId: string; name: string; ruleId: string | null };
}

export interface NetworkAddressDto {
  address: string;
  prefixLength: number;
  family: 'ipv4' | 'ipv6';
  scope: string;
  dynamic: boolean;
  /** Added through Decabill (removable). */
  managed: boolean;
  entryId: string | null;
  /** Primary address of the primary interface. */
  protected: boolean;
  /** Owning module of a managed address; null otherwise. */
  owner: NetworkRowOwnerDto | null;
}

/** Created by the system / provider / other tools (read-only here) or by the Network Manager (manageable). */
export type NetworkInterfaceOrigin = 'system' | 'decabill';

export interface NetworkInterfaceDto {
  name: string;
  /** `physical`, `bond`, `vlan`, `bridge`, `wireguard`, `dummy`, `vxlan`, `gretap`, ... (`ip -d link`). */
  kind: string;
  /** `decabill` for bonds and VLANs created by the Network Manager; everything else is `system`. */
  origin: NetworkInterfaceOrigin;
  /** Bond (or bridge) the interface is a member of. */
  master: string | null;
  /** VLANs: tag and parent interface. */
  vlanId: number | null;
  parent: string | null;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  /** Carries the default route: can never be brought down. */
  primary: boolean;
  /** Module that created and manages the interface (by name prefix, e.g. `dic-*` of Interconnect); null otherwise. */
  owner: NetworkRowOwnerDto | null;
  addresses: NetworkAddressDto[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
}

/** A bond of the server (system-provided, read-only) or created by the Network Manager. */
export interface NetworkBondDto {
  name: string;
  origin: NetworkInterfaceOrigin;
  /** Network Manager entry (Decabill bonds only). */
  entryId: string | null;
  mode: string | null;
  members: string[];
  miimon: number | null;
  primary: string | null;
  lacpRate: string | null;
  xmitHashPolicy: string | null;
  mtu: number | null;
  /** `present` on the server, `missing` (a Decabill bond the server does not have, e.g. a failed boot apply). */
  status: 'present' | 'missing';
  /** Operational state of the bond (`UP`, `DOWN`, ...); null while missing. */
  state: string | null;
}

/** A VLAN of the server (system-provided, read-only) or created by the Network Manager. */
export interface NetworkVlanDto {
  name: string;
  origin: NetworkInterfaceOrigin;
  entryId: string | null;
  parent: string | null;
  vlanId: number | null;
  mtu: number | null;
  /**
   * `present`, `waiting_parent` (Decabill VLAN whose parent, e.g. an Interconnect tunnel, does not exist yet: it is
   * created as soon as the parent is up) or `missing`.
   */
  status: 'present' | 'waiting_parent' | 'parent_unsupported' | 'missing';
  state: string | null;
}

export interface NetworkRouteDto {
  destination: string;
  gateway: string | null;
  device: string | null;
  metric: number | null;
  protocol: string | null;
  family: 'ipv4' | 'ipv6';
  managed: boolean;
  entryId: string | null;
  owner: NetworkRowOwnerDto | null;
}

export interface NetworkPolicyRuleDto {
  priority: number | null;
  selector: string;
  table: string;
  family: 'ipv4' | 'ipv6';
}

export interface NetworkMasqueradeDto {
  id: string;
  interface: string;
  source: string;
  family: 'ipv4' | 'ipv6';
  owner: NetworkRowOwnerDto | null;
}

export interface NetworkListeningPortDto {
  protocol: 'tcp' | 'udp';
  port: number;
  address: string;
  process: string | null;
  public: boolean;
}

export interface NetworkChangeDto {
  id: string;
  kind: string;
  status: NetworkManagerChangeStatus;
  details: Record<string, unknown>;
  error: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

export interface NetworkManagerOverviewDto {
  collectedAt: string;
  /** Decabill helper program and units present. */
  toolingInstalled: boolean;
  /** Install or uninstall running in the background. */
  toolingBusy: boolean;
  /** Customer without write access (catalog add-on config); admins always write. */
  readOnly: boolean;
  rollbackSeconds: number;
  sshPorts: number[];
  agentPort: number;
  /** Ports that can never be blocked (SSH and node agent). */
  protectedPorts: number[];
  dockerDetected: boolean;
  os: string | null;
  firewall: {
    active: NetworkFirewallBackend | null;
    /**
     * Backend whose rules are listed and managed: the active one, else (firewall off) the one holding Decabill rules,
     * else the distribution default; null when no firewall tooling is installed. Rules can be added and removed while
     * the firewall is off; they take effect when it is enabled (with this backend).
     */
    rulesBackend: NetworkFirewallBackend | null;
    /** Distribution default backend (used by "Enable firewall" when no rules are stored yet). */
    defaultBackend: NetworkFirewallBackend;
    backends: NetworkFirewallBackendDto[];
    defaultIncomingPolicy: string | null;
    rules: NetworkFirewallRuleDto[];
    /** Foreign nftables tables (listed only). */
    nftTables: string[];
  };
  /** IDS / IPS of the service as stored (details: `.../ips`). */
  ips: { status: NetworkIpsStatus; mode: NetworkIpsMode };
  networkStack: string[];
  primaryInterface: string | null;
  interfaces: NetworkInterfaceDto[];
  /** Bonds of the server and the ones created by the Network Manager. */
  bonds: NetworkBondDto[];
  /** VLANs of the server and the ones created by the Network Manager. */
  vlans: NetworkVlanDto[];
  routes: NetworkRouteDto[];
  policyRules: NetworkPolicyRuleDto[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  /** Module that needs forwarding of a family (it cannot be switched off while owned); null otherwise. */
  forwardingOwners: { ipv4: NetworkRowOwnerDto | null; ipv6: NetworkRowOwnerDto | null };
  masquerades: NetworkMasqueradeDto[];
  listeningPorts: NetworkListeningPortDto[];
  changes: NetworkChangeDto[];
}

/** Result of a change: applied (confirmed), or not confirmed and rolled back by the host. */
export interface NetworkChangeResultDto {
  changeId: string;
  status: NetworkManagerChangeStatus;
}

// ---- requests ----

export class NetworkFirewallRuleCreateDto {
  @IsIn(['allow', 'deny', 'reject'])
  action!: 'allow' | 'deny' | 'reject';

  @IsIn(['tcp', 'udp', 'icmp', 'gre', 'esp', 'any'])
  protocol!: 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';

  /** `80`, `8000-8100`; empty = every port. */
  @IsOptional()
  @IsString()
  @MaxLength(11)
  port?: string;

  /** Source network (CIDR or address); empty = any. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;

  @IsOptional()
  @IsIn(['ipv4', 'ipv6', 'both'])
  family?: 'ipv4' | 'ipv6' | 'both';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  comment?: string;

  /**
   * Incoming interface (exact name, e.g. a private network interface). Forward rules, outgoing interfaces and
   * interface wildcards are reserved for add-on modules.
   */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  inInterface?: string;

  /** Destination network (CIDR or address); empty = any. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  destination?: string;
}

export class NetworkFirewallPortDto {
  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsIn(['tcp', 'udp'])
  protocol!: 'tcp' | 'udp';
}

/** Enables the distribution's firewall (default deny) with allow rules for the given ports plus the protected ports. */
export class NetworkFirewallEnableDto {
  @IsArray()
  @ArrayMaxSize(64)
  @ValidateNested({ each: true })
  @Type(() => NetworkFirewallPortDto)
  ports!: NetworkFirewallPortDto[];
}

export class NetworkAddressCreateDto {
  @IsString()
  @MaxLength(15)
  interface!: string;

  /** Address with prefix (`203.0.113.10/32`); a bare address gets /32 or /128. */
  @IsString()
  @MaxLength(64)
  address!: string;
}

export class NetworkRouteCreateDto {
  @IsString()
  @MaxLength(64)
  destination!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  interface?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4_294_967_295)
  metric?: number;
}

export class NetworkForwardingDto {
  @IsIn(['ipv4', 'ipv6'])
  family!: 'ipv4' | 'ipv6';

  @IsBoolean()
  enabled!: boolean;
}

export class NetworkMasqueradeCreateDto {
  @IsString()
  @MaxLength(15)
  interface!: string;

  @IsString()
  @MaxLength(64)
  source!: string;
}

export class NetworkBondCreateDto {
  /** `bond0` (lower-case letters, digits, `_`, `-`; at most 15 characters). */
  @IsString()
  @MaxLength(15)
  name!: string;

  @IsOptional()
  @IsIn([...NETWORK_BOND_MODES])
  mode?: NetworkBondMode;

  /** Member interfaces (physical or dummy, not the primary interface, not enslaved elsewhere). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NETWORK_BOND_MEMBERS)
  @IsString({ each: true })
  @MaxLength(15, { each: true })
  members!: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  miimon?: number;

  /** Preferred member (active-backup, balance-tlb, balance-alb). */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  primary?: string;

  /** 802.3ad only. */
  @IsOptional()
  @IsIn([...NETWORK_BOND_LACP_RATES])
  lacpRate?: 'slow' | 'fast';

  /** balance-xor, 802.3ad, balance-tlb only. */
  @IsOptional()
  @IsIn([...NETWORK_BOND_HASH_POLICIES])
  xmitHashPolicy?: (typeof NETWORK_BOND_HASH_POLICIES)[number];

  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number;
}

/** Bond update: the name stays; every other field replaces the current value (omitted = keep). */
export class NetworkBondUpdateDto {
  @IsOptional()
  @IsIn([...NETWORK_BOND_MODES])
  mode?: NetworkBondMode;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NETWORK_BOND_MEMBERS)
  @IsString({ each: true })
  @MaxLength(15, { each: true })
  members?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  miimon?: number;

  /** Empty string or null clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  primary?: string | null;

  @IsOptional()
  @IsIn([...NETWORK_BOND_LACP_RATES, ''])
  lacpRate?: 'slow' | 'fast' | '' | null;

  @IsOptional()
  @IsIn([...NETWORK_BOND_HASH_POLICIES, ''])
  xmitHashPolicy?: (typeof NETWORK_BOND_HASH_POLICIES)[number] | '' | null;

  /** Null clears it. */
  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number | null;
}

export class NetworkVlanCreateDto {
  /** Physical interface, bond or Layer-2 tunnel (gretap / VXLAN). */
  @IsString()
  @MaxLength(15)
  parent!: string;

  @IsInt()
  @Min(1)
  @Max(4094)
  vlanId!: number;

  /** Default `<parent>.<vlanId>`. */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number;
}

/** VLAN update: the parent stays; omitted fields keep their value. */
export class NetworkVlanUpdateDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4094)
  vlanId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  name?: string;

  /** Null clears it. */
  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number | null;
}

export class NetworkLinkStateDto {
  @IsIn(['up', 'down'])
  state!: 'up' | 'down';
}
