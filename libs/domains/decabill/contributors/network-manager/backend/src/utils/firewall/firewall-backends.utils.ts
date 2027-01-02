import type { NetworkFirewallBackend, NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import {
  NETWORK_MANAGER_FIREWALL_FILE,
  NETWORK_MANAGER_FIREWALL_UNIT,
} from '../../constants/network-manager.constants';

import { buildFirewalldAddCommand, buildFirewalldDeleteCommand, firewalldRuleKind } from './firewalld.utils';
import { interfaceWildcardPrefix } from './protected-ports.utils';
import { buildUfwAddCommand, buildUfwDeleteCommand } from './ufw.utils';

/**
 * Whether the backend can express the rule (null) or why not. ufw has no ICMP rules on its command line; firewalld
 * cannot match interfaces in rich rules: an incoming interface only as "accept everything from it" (bound to the
 * Decabill zone, exact names), forward rules only as allow rules of the Decabill policies.
 */
export function backendSupportsRule(backend: NetworkFirewallBackend, rule: NetworkFirewallRuleSpec): string | null {
  if (backend === 'ufw' && rule.protocol === 'icmp') {
    return 'ufw cannot manage ICMP rules';
  }

  if (backend === 'firewalld') {
    const kind = firewalldRuleKind(rule);

    if (kind === 'zone-interface' && interfaceWildcardPrefix(rule.inInterface)) {
      return 'firewalld cannot match interface wildcards';
    }

    if (kind === 'unsupported-interface') {
      return 'firewalld can only accept all traffic of an interface (no other conditions)';
    }

    if (kind === 'unsupported-forward') {
      return 'firewalld forward rules need an interface and can only allow traffic';
    }
  }

  return null;
}

/** Native add / delete commands of a rule on ufw and firewalld (nftables regenerates its file instead). */
export function buildNativeRuleCommands(
  backend: 'ufw' | 'firewalld',
  rule: NetworkFirewallRuleSpec,
  ruleId: string,
): { add: string; remove: string } {
  return backend === 'ufw'
    ? { add: buildUfwAddCommand(rule, ruleId), remove: buildUfwDeleteCommand(rule) }
    : { add: buildFirewalldAddCommand(rule), remove: buildFirewalldDeleteCommand(rule) };
}

export function buildFirewallEnableCommands(params: {
  backend: 'ufw' | 'firewalld' | 'nftables';
  /** Native add commands of the initial allow rules (ufw / firewalld). */
  ruleCommands: readonly string[];
}): { apply: string; rollback: string } {
  switch (params.backend) {
    case 'ufw':
      return {
        apply: [
          'ufw default deny incoming',
          'ufw default allow outgoing',
          ...params.ruleCommands,
          'ufw --force enable',
        ].join('\n'),
        rollback: 'ufw --force disable',
      };
    case 'firewalld':
      return {
        apply: ['systemctl enable --now firewalld', 'firewall-cmd --state', ...params.ruleCommands].join('\n'),
        rollback: 'systemctl disable --now firewalld',
      };
    case 'nftables':
      return {
        apply: [
          `nft -f ${NETWORK_MANAGER_FIREWALL_FILE}`,
          `systemctl enable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
        rollback: [
          'nft delete table inet decabill 2> /dev/null || true',
          `systemctl disable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
      };
  }
}

export function buildFirewallDisableCommands(backend: 'ufw' | 'firewalld' | 'nftables'): {
  apply: string;
  rollback: string;
} {
  switch (backend) {
    case 'ufw':
      return { apply: 'ufw --force disable', rollback: 'ufw --force enable' };
    case 'firewalld':
      return { apply: 'systemctl disable --now firewalld', rollback: 'systemctl enable --now firewalld' };
    case 'nftables':
      return {
        apply: [
          'nft delete table inet decabill 2> /dev/null || true',
          `systemctl disable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
        rollback: [
          `nft -f ${NETWORK_MANAGER_FIREWALL_FILE}`,
          `systemctl enable ${NETWORK_MANAGER_FIREWALL_UNIT} > /dev/null 2>&1 || true`,
        ].join('\n'),
      };
  }
}
