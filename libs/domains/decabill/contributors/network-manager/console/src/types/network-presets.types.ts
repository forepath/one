/** Console copies of the IDS / IPS and preset API types of the Network add-on. */
import type { NETWORK_IPS_PROTECTION_KEYS } from '../constants/network-presets.constants';

import type { NetworkFamily, NetworkRuleAction, NetworkRuleProtocol } from './network-manager.types';

export type NetworkIpsStatus = 'off' | 'installing' | 'active' | 'removing' | 'failed';
/** `detect` only reports attacks, `block` blocks their addresses. */
export type NetworkIpsMode = 'detect' | 'block';

export type NetworkIpsProtectionKey = (typeof NETWORK_IPS_PROTECTION_KEYS)[number];

export interface NetworkIpsProtection {
  key: NetworkIpsProtectionKey;
  enabled: boolean;
  maxRetries: number;
  /** Seconds in which the failures have to happen. */
  findTime: number;
  /** Seconds an address stays blocked; -1 = until it is unblocked. */
  banTime: number;
}

export interface NetworkIpsConfig {
  mode: NetworkIpsMode;
  protections: NetworkIpsProtection[];
  allowlist: string[];
}

export type NetworkIpsSettingsInput = Partial<NetworkIpsConfig>;

export interface NetworkIpsProtectionState extends NetworkIpsProtection {
  /** The server software exists on the host; null while unknown. */
  available: boolean | null;
}

export interface NetworkIpsBlockedAddress {
  address: string;
  /** Protection that blocked it, or `manual`. */
  protection: string;
  since: string | null;
  /** Null: until it is unblocked. */
  until: string | null;
}

export type NetworkIpsBuiltinReason =
  | 'local'
  | 'decabill'
  | 'server'
  | 'gateway'
  | 'interconnect'
  | 'containers'
  | 'private';

export interface NetworkIpsState {
  status: NetworkIpsStatus;
  error: string | null;
  readOnly: boolean;
  mode: NetworkIpsMode;
  protections: NetworkIpsProtectionState[];
  allowlist: string[];
  presetAllowlist: string[];
  builtinAllowlist: Array<{ value: string; reason: NetworkIpsBuiltinReason }>;
  /** Mode and protections come from this preset. */
  preset: { assignmentId: string; presetId: string; name: string } | null;
  /** Null while IDS / IPS is off or the server does not answer. */
  live: {
    running: boolean;
    version: string | null;
    foreignJails: string[];
    blockedCount: number;
    blocked: NetworkIpsBlockedAddress[];
  } | null;
}

export type NetworkPresetKind = 'firewall' | 'ips';
export type NetworkPresetState = 'pending' | 'sync' | 'update_available' | 'failed';
export type NetworkPresetIssueCode =
  | 'duplicate'
  | 'unsupported'
  | 'protected_port'
  | 'interface_missing'
  | 'service_missing'
  | 'limit';

export interface NetworkPresetIssue {
  /** Rule id (firewall) or protection key (IDS / IPS). */
  ref: string;
  code: NetworkPresetIssueCode;
}

export interface NetworkPresetRule {
  id: string;
  enabled: boolean;
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port: string | null;
  source: string | null;
  destination: string | null;
  inInterface: string | null;
  family: NetworkFamily | 'both';
  comment: string | null;
}

/** Rule of a create / update request; a known `id` keeps the rule (and the switches of single services). */
export interface NetworkPresetRuleInput {
  id?: string;
  enabled: boolean;
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port?: string;
  source?: string;
  destination?: string;
  inInterface?: string;
  family?: NetworkFamily | 'both';
  comment?: string;
}

export interface NetworkPreset {
  id: string;
  kind: NetworkPresetKind;
  /** Null: provided to every customer. */
  userId: string | null;
  provided: boolean;
  readOnly: boolean;
  name: string;
  description: string;
  version: number;
  rules: NetworkPresetRule[] | null;
  ips: NetworkIpsConfig | null;
  /** Of the services the user sees; `halted`: stopped for a customer at a failed service until it is resumed. */
  rolloutState: 'idle' | 'running' | 'halted';
  assignmentCounts: Record<NetworkPresetState, number>;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkPresetAssignment {
  id: string;
  presetId: string;
  presetName: string;
  kind: NetworkPresetKind;
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  state: NetworkPresetState;
  /** Rule id or protection key switched on or off for this service only. */
  overrides: Record<string, boolean>;
  issues: NetworkPresetIssue[];
  error: string | null;
  appliedVersion: number | null;
  appliedAt: string | null;
}

export interface NetworkPresetDetail extends NetworkPreset {
  assignments: NetworkPresetAssignment[];
}

export interface NetworkServicePreset extends NetworkPresetAssignment {
  provided: boolean;
  version: number;
  rules: NetworkPresetRule[] | null;
  ips: NetworkIpsConfig | null;
}

export interface NetworkAvailablePreset {
  id: string;
  kind: NetworkPresetKind;
  name: string;
  description: string;
  provided: boolean;
}

export interface NetworkServicePresets {
  assigned: NetworkServicePreset[];
  available: NetworkAvailablePreset[];
}

export interface NetworkPresetService {
  subscriptionId: string;
  itemId: string;
  name: string;
  subscriptionNumber: string | null;
  presetIds: string[];
}

export interface CreateNetworkPresetInput {
  kind: NetworkPresetKind;
  name: string;
  description: string;
  rules?: NetworkPresetRuleInput[];
  ips?: NetworkIpsSettingsInput;
  /** Admins: the customer; left out, the preset is provided to every customer. */
  userId?: string;
}

export interface UpdateNetworkPresetInput {
  version: number;
  name: string;
  description: string;
  rules?: NetworkPresetRuleInput[];
  ips?: NetworkIpsSettingsInput;
}

/** The service of a tab and the API area to use. */
export interface NetworkServiceRef {
  subscriptionId: string;
  itemId: string;
  adminMode: boolean;
}

/** Answer after a preset was applied to several services. */
export interface NetworkPresetAssignmentCounts {
  assigned: number;
  skipped: number;
}

/** Rule or protection of a preset that a service can switch on its own. */
export interface NetworkPresetEntry {
  ref: string;
  enabled: boolean;
  label: string;
}
