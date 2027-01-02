import type { NetworkFirewallRuleInput, NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import type { NetworkPresetIssue } from '../constants/network-presets.constants';

import type { NetworkIpsConfig } from './network-ips.types';

/** Rule of a firewall preset. The id stays the same over versions: overrides and server rules refer to it. */
export interface NetworkPresetRule extends NetworkFirewallRuleSpec {
  id: string;
  enabled: boolean;
}

export interface NetworkFirewallPresetSpec {
  rules: NetworkPresetRule[];
}

export type NetworkPresetSpec = NetworkFirewallPresetSpec | NetworkIpsConfig;

export interface NetworkPresetRuleInput extends NetworkFirewallRuleInput {
  id?: unknown;
  enabled?: unknown;
}

/** Rule row on a server, as far as planning needs it. */
export interface PresetPlanRow {
  id: string;
  backend: string;
  spec: NetworkFirewallRuleSpec;
  ownerModule: string | null;
  presetAssignmentId: string | null;
  presetRuleId: string | null;
}

export interface PresetRulePlan<T extends PresetPlanRow> {
  /** Rows of the preset that stay as they are. */
  kept: T[];
  removed: T[];
  /** Rules to add, in the preset's order. */
  added: NetworkPresetRule[];
  issues: NetworkPresetIssue[];
}

/** Tells a running rollout that there may be new work; `woken` keeps the call until the loop looks again. */
export interface RolloutSignal {
  woken: boolean;
  wake: () => void;
}

/**
 * `running`: the job applies the waiting assignments one after another. A failure stops the rollout only for its customer
 * (`rolloutHeld` of the assignments).
 */
export type NetworkPresetRolloutState = 'idle' | 'running';
