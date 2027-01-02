import type { NetworkFamily, NetworkRuleAction, NetworkRuleProtocol } from './network-manager.types';
import type { NetworkIpsMode, NetworkIpsProtectionKey } from './network-presets.types';

/** Form row of a protection that is on; times in minutes. */
export interface IpsProtectionForm {
  key: NetworkIpsProtectionKey;
  maxRetries: string | number;
  findMinutes: string | number;
  /** Empty: blocked until it is unblocked. */
  banMinutes: string | number;
}

export interface IpsSettingsForm {
  mode: NetworkIpsMode;
  protections: IpsProtectionForm[];
  allowlist: Array<{ value: string }>;
}

export interface PresetRuleForm {
  id: string | null;
  enabled: boolean;
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port: string;
  source: string;
  destination: string;
  inInterface: string;
  family: NetworkFamily | 'both';
  comment: string;
}

export interface PresetForm {
  name: string;
  description: string;
  /** Admins: the customer; empty = provided to every customer. */
  userId: string;
  rules: PresetRuleForm[];
  ips: IpsSettingsForm;
}
