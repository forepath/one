import { OVERVIEW } from '../testing/network-manager.testing';
import type { NetworkFirewallRule } from '../types/network-manager.types';

import { NETWORK_RULE_ACTION_LABELS, rulePortLabel, ruleState } from './network-firewall.labels';

describe('firewall labels', () => {
  const rule: NetworkFirewallRule = { ...OVERVIEW.firewall.rules[1], managed: false };

  it.each<[Partial<NetworkFirewallRule>, string]>([
    [{ missing: true, inEffect: false }, 'Not found on the server any more'],
    [{ inEffect: false, protected: true }, 'Takes effect when the firewall is enabled'],
    [{ owner: { module: 'interconnect', label: 'Interconnect' } }, 'Managed by Interconnect'],
    [{ preset: { assignmentId: 'a', presetId: 'p', name: 'Web', ruleId: 'r' } }, 'From the preset Web'],
    [{ protected: true, managed: true }, 'Keeps SSH or the node agent reachable'],
    [{ managed: true }, 'Added through Decabill'],
    [{}, 'Configured on the server (read-only here)'],
  ])('say where a rule comes from (%o)', (change, label) => {
    expect(ruleState({ ...rule, ...change }).label).toBe(label);
  });

  it('write ports with their protocol', () => {
    expect(rulePortLabel({ port: '443', protocol: 'tcp' })).toBe('443/tcp');
    expect(rulePortLabel({ port: '53', protocol: 'any' })).toBe('53');
    expect(rulePortLabel({ port: null, protocol: 'any' })).toBe('All');
    expect(rulePortLabel({ port: null, protocol: 'icmp' })).toBe('icmp');
    expect(NETWORK_RULE_ACTION_LABELS['limit']).toBe('Limit');
  });
});
