import type { HostTunnel } from '@decabill/network-manager-api';

import type { NetworkIpsMode, NetworkIpsProtectionKey } from '../constants/network-ips.constants';
import type { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';

export interface NetworkIpsProtection {
  key: NetworkIpsProtectionKey;
  enabled: boolean;
  maxRetries: number;
  /** Seconds in which the failures have to happen. */
  findTime: number;
  /** Seconds an address stays blocked; -1 = until it is unblocked. */
  banTime: number;
}

/** Settings of IDS / IPS: of one service, or of a preset. */
export interface NetworkIpsConfig {
  mode: NetworkIpsMode;
  protections: NetworkIpsProtection[];
  /** Networks that are never blocked (besides the built-in ones). */
  allowlist: string[];
}

export type IpsBuiltinReason = 'local' | 'decabill' | 'server' | 'gateway' | 'interconnect' | 'containers' | 'private';

export interface IpsBuiltinRange {
  value: string;
  reason: IpsBuiltinReason;
}

export interface ProtectionSource {
  /** Fail2Ban filter shipped with the distribution package (no own patterns). */
  filter: string;
  /** Journal matches (systemd backend), or log files on the host (first existing pattern wins). */
  journal?: string;
  logs?: readonly string[];
  /** Host check: a systemd unit of the server exists. */
  units?: readonly string[];
}

/** Protections of the host: which servers are installed and whether their log source exists. */
export interface IpsHostService {
  key: NetworkIpsProtectionKey;
  present: boolean;
  /** Log file pattern that exists on the host (file based protections). */
  logPath: string | null;
}

export interface IpsRenderInput {
  config: NetworkIpsConfig;
  ignoreRanges: readonly string[];
  sources: readonly string[];
  services: readonly IpsHostService[];
  ownInstall: boolean;
  /** Tunnels to the customer's other servers. */
  tunnels?: readonly HostTunnel[];
}

export interface IpsBlockedAddress {
  address: string;
  /** Protection key or `manual`. */
  protection: string;
  since: string | null;
  /** Null = until it is unblocked. */
  until: string | null;
}

export interface IpsJailState {
  key: string;
  /** Counters since the jail started. */
  totalFailed: number;
  currentlyBlocked: number;
  totalBlocked: number;
}

export interface IpsHostState {
  installed: boolean;
  /** Fail2Ban was installed by Decabill. */
  ownInstall: boolean;
  version: string | null;
  active: boolean;
  /** Changes with every start of Fail2Ban (its counters start again). */
  epoch: string | null;
  hash: string | null;
  tableLoaded: boolean;
  /** Address Decabill is connected from right now (SSH only). */
  source: string | null;
  sources: string[];
  /** Jails that are not Decabill's. */
  foreignJails: string[];
  services: IpsHostService[];
  jails: IpsJailState[];
  blocked: IpsBlockedAddress[];
}

/** Time for the installation, and before it for the server to answer. */
export interface IpsSetupLimits {
  installMs: number;
  reachableMs: number;
}

/** What applies on one service: its own settings, or the ones of its preset. */
export interface EffectiveConfig {
  config: NetworkIpsConfig;
  assignment: NetworkManagerPresetAssignmentEntity | null;
}

/** `installing` and `removing` run in the background; `failed` keeps the reason in `error`. */
export type NetworkIpsStatus = 'off' | 'installing' | 'active' | 'removing' | 'failed';

/** Host counters of the last collection (Fail2Ban counts from its start), for the charts. Never addresses. */
export interface NetworkIpsCounters {
  epoch: string | null;
  hash: string | null;
  failed: number;
  blocked: number;
}
