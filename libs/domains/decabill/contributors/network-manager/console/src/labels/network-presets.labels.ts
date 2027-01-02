import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { NetworkRuleAction, NetworkRuleProtocol } from '../types/network-manager.types';
import type {
  NetworkPreset,
  NetworkPresetIssueCode,
  NetworkPresetRule,
  NetworkPresetState,
  NetworkServicePreset,
} from '../types/network-presets.types';
import { presetServiceCount } from '../utils/network-preset-counts.utils';

export function presetStateStates(): Record<NetworkPresetState, FpcTableState> {
  return {
    sync: {
      label: $localize`:@@network-manager-presetSync:In sync`,
      tone: 'success',
      icon: 'check2',
    },
    pending: {
      label: $localize`:@@network-manager-presetPending:Waiting to be applied`,
      tone: 'info',
      icon: 'hourglass-split',
    },
    update_available: {
      label: $localize`:@@network-manager-presetUpdateAvailable:Update available`,
      tone: 'warning',
      icon: 'arrow-up-circle',
    },
    failed: {
      label: $localize`:@@network-manager-statusFailed:Failed`,
      tone: 'danger',
      icon: 'exclamation-octagon',
    },
  };
}

export function presetIssueLabel(code: NetworkPresetIssueCode): string {
  switch (code) {
    case 'duplicate':
      return $localize`:@@network-manager-issueDuplicate:The same rule exists on this server already`;
    case 'unsupported':
      return $localize`:@@network-manager-issueUnsupported:Not supported by the firewall of this server`;
    case 'protected_port':
      return $localize`:@@network-manager-issueProtectedPort:Would block SSH or the node agent`;
    case 'interface_missing':
      return $localize`:@@network-manager-issueInterfaceMissing:The interface does not exist on this server`;
    case 'service_missing':
      return $localize`:@@network-manager-issueServiceMissing:The software is not installed on this server`;
    case 'limit':
      return $localize`:@@network-manager-issueLimit:The server has the highest possible number of rules`;
    default:
      return code;
  }
}

export function ruleActionLabels(): Record<NetworkRuleAction, string> {
  return {
    allow: $localize`:@@network-manager-actionAllow:Allow`,
    deny: $localize`:@@network-manager-actionDeny:Deny`,
    reject: $localize`:@@network-manager-actionReject:Reject`,
  };
}

export function ruleProtocolLabels(): Record<NetworkRuleProtocol, string> {
  return {
    tcp: 'TCP',
    udp: 'UDP',
    icmp: 'ICMP',
    gre: 'GRE',
    esp: 'ESP (IPsec)',
    any: $localize`:@@network-manager-protocolAny:Any protocol`,
  };
}

/** One line for a preset rule: "Allow 443/tcp, 203.0.113.0/24 (Office)". */
export function presetRuleLabel(rule: Omit<NetworkPresetRule, 'id' | 'enabled'>): string {
  const service = rule.port ? `${rule.port}/${rule.protocol}` : ruleProtocolLabels()[rule.protocol];
  const details = [service, rule.source, rule.destination ? `→ ${rule.destination}` : null, rule.inInterface].filter(
    Boolean,
  );

  return `${ruleActionLabels()[rule.action]} ${details.join(', ')}${rule.comment ? ` (${rule.comment})` : ''}`;
}

/** Words of the presets that a service uses. */
export const NETWORK_SERVICE_PRESETS_LABELS = {
  title: $localize`:@@network-manager-presets:Presets`,
  empty: $localize`:@@network-manager-noServicePresets:No preset is applied to this service.`,
  add: $localize`:@@network-manager-addPreset:Apply preset`,
  preset: $localize`:@@network-manager-preset:Preset`,
  addHint: $localize`:@@network-manager-addPresetHint:The rules of the preset are added to the server and follow its changes. The rules you added yourself stay.`,
  addIpsHint: $localize`:@@network-manager-addIpsPresetHint:Mode and protections follow the preset. IDS / IPS is turned on if it is off. Your own allowed addresses stay.`,
  apply: $localize`:@@network-manager-apply:Apply`,
  switchTitle: $localize`:@@network-manager-presetSwitches:Rules on this server`,
  switchHint: $localize`:@@network-manager-presetSwitchesHint:Rules switched here differ from the preset on this server only. Later changes of the preset then wait for your confirmation.`,
  noRules: $localize`:@@network-manager-presetNoRules:The preset has no rules.`,
  update: $localize`:@@network-manager-presetUpdate:Apply update`,
  retry: $localize`:@@network-manager-presetRetry:Try again`,
  detach: $localize`:@@network-manager-presetDetach:Remove preset`,
  detachText: $localize`:@@network-manager-presetDetachText:The rules stay on the server as your own rules and no longer follow the preset.`,
  detachIpsText: $localize`:@@network-manager-presetDetachIpsText:The settings stay on the server and no longer follow the preset.`,
  applied: $localize`:@@network-manager-presetApplied:The preset was applied.`,
  detached: $localize`:@@network-manager-presetDetached:The preset was removed from the service.`,
  failed: $localize`:@@network-manager-presetFailed:The preset could not be applied.`,
  colState: $localize`:@@network-manager-colState:State`,
  colOwn: $localize`:@@network-manager-presetSwitched:Switched here`,
  colNotes: $localize`:@@network-manager-presetNotes:Without effect`,
  colVersion: $localize`:@@network-manager-presetVersion:Version`,
  colError: $localize`:@@network-manager-colError:Error`,
} as const;

/** How a preset stands on one server; an error says why it could not be applied. */
export function servicePresetState({ state, error }: NetworkServicePreset): FpcTableState {
  const shown = presetStateStates()[state];

  return { ...shown, label: error ? `${shown.label}: ${error}` : shown.label };
}

/** The worst state among the services of a preset. */
export function presetOverallState(preset: NetworkPreset): FpcTableState {
  const states = presetStateStates();

  if (presetServiceCount(preset) === 0) {
    return {
      label: $localize`:@@network-manager-presetUnused:Not applied to a service`,
      tone: 'neutral',
      icon: 'dash-circle',
    };
  }

  if (preset.assignmentCounts.failed > 0) return states.failed;

  if (preset.rolloutState === 'halted') {
    return {
      label: $localize`:@@network-manager-presetHaltedState:Rollout stopped`,
      tone: 'warning',
      icon: 'pause-circle',
    };
  }

  if (preset.assignmentCounts.pending > 0) {
    return {
      label: $localize`:@@network-manager-presetRolling:Being applied`,
      tone: 'info',
      icon: 'hourglass-split',
    };
  }

  return preset.assignmentCounts.update_available > 0 ? states.update_available : states.sync;
}
