import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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

import type { NetworkFirewallBackend } from '../constants/network-manager.constants';
import type { NetworkManagerChangeStatus } from '../entities/network-manager-change.entity';

// ---- responses ----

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
  direction: 'in';
  action: 'allow' | 'deny' | 'reject' | 'limit';
  protocol: 'tcp' | 'udp' | 'icmp' | 'any';
  /** `80`, `8000-8100` or null (every port). */
  port: string | null;
  source: string | null;
  family: 'ipv4' | 'ipv6' | 'both';
  comment: string | null;
  /** Native representation (ufw line, rich rule, nftables statement). */
  raw: string;
  /** Decabill rule not found on the host (removed outside Decabill). */
  missing: boolean;
  /** False while the firewall is off: the rule is stored and takes effect when the firewall is enabled. */
  inEffect: boolean;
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
}

export interface NetworkInterfaceDto {
  name: string;
  state: string;
  mac: string | null;
  mtu: number | null;
  loopback: boolean;
  /** Carries the default route: can never be brought down. */
  primary: boolean;
  addresses: NetworkAddressDto[];
  rxBytes: number | null;
  txBytes: number | null;
  rxPackets: number | null;
  txPackets: number | null;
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
  networkStack: string[];
  primaryInterface: string | null;
  interfaces: NetworkInterfaceDto[];
  routes: NetworkRouteDto[];
  policyRules: NetworkPolicyRuleDto[];
  forwarding: { ipv4: boolean; ipv6: boolean };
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

  @IsIn(['tcp', 'udp', 'icmp', 'any'])
  protocol!: 'tcp' | 'udp' | 'icmp' | 'any';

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

export class NetworkLinkStateDto {
  @IsIn(['up', 'down'])
  state!: 'up' | 'down';
}
