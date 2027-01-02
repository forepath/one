import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { NetworkFirewallRule } from '../types/network-manager.types';

import { NETWORK_LABELS, ownedTitle, presetTitle } from './network-manager.labels';
import { ruleActionLabels } from './network-presets.labels';

export const NETWORK_RULE_ACTION_LABELS: Record<string, string> = {
  ...ruleActionLabels(),
  limit: $localize`:@@network-manager-actionLimit:Limit`,
};

/** Where a rule comes from, and whether it has an effect. */
export function ruleState(rule: NetworkFirewallRule): FpcTableState {
  if (rule.missing) return { label: NETWORK_LABELS.missing, tone: 'warning', icon: 'exclamation-triangle' };

  if (!rule.inEffect) {
    return {
      label: $localize`:@@network-manager-notInEffectTitle:Takes effect when the firewall is enabled`,
      tone: 'neutral',
      icon: 'pause-circle',
    };
  }

  if (rule.owner) return { label: ownedTitle(rule.owner), tone: 'info', icon: 'lock' };

  if (rule.preset) return { label: presetTitle(rule.preset.name), tone: 'info', icon: 'lock' };

  if (rule.protected) {
    return {
      label: $localize`:@@network-manager-protectedTitle:Keeps SSH or the node agent reachable`,
      tone: 'info',
      icon: 'lock',
    };
  }

  return rule.managed
    ? {
        label: $localize`:@@network-manager-managedTitle:Added through Decabill`,
        tone: 'success',
        icon: 'check2',
      }
    : {
        label: $localize`:@@network-manager-nativeTitle:Configured on the server (read-only here)`,
        tone: 'neutral',
        icon: 'hdd-network',
      };
}

/** "443/tcp", "ICMP" or every port. */
export function rulePortLabel(rule: Pick<NetworkFirewallRule, 'port' | 'protocol'>): string {
  if (rule.port) return `${rule.port}${rule.protocol !== 'any' ? `/${rule.protocol}` : ''}`;

  return rule.protocol === 'any' ? $localize`:@@network-manager-allPorts:All` : rule.protocol;
}
