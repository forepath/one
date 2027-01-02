import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import { backendSupportsRule } from './firewall-backends.utils';

function rule(overrides: Partial<NetworkFirewallRuleSpec> = {}): NetworkFirewallRuleSpec {
  return {
    action: 'allow',
    protocol: 'tcp',
    portFrom: 443,
    portTo: 443,
    source: null,
    family: 'both',
    comment: 'HTTPS',
    ...overrides,
  };
}

describe('firewalls', () => {
  const linkAccept = rule({
    protocol: 'any',
    portFrom: null,
    portTo: null,
    comment: '',
    chain: 'input',
    inInterface: 'dic-*',
  });
  const forward = rule({
    protocol: 'any',
    portFrom: null,
    portTo: null,
    comment: '',
    chain: 'forward',
    inInterface: 'dic-*',
    outInterface: 'dic-*',
  });
  const wgPort = rule({
    protocol: 'udp',
    portFrom: 51820,
    portTo: 51820,
    source: '198.51.100.7/32',
    family: 'ipv4',
    comment: '',
  });

  it('refuses what firewalld cannot express', () => {
    expect(backendSupportsRule('firewalld', linkAccept)).toBe('firewalld cannot match interface wildcards');
    expect(backendSupportsRule('firewalld', { ...wgPort, inInterface: 'enp7s0' })).toContain('accept all traffic');
    expect(backendSupportsRule('firewalld', { ...forward, action: 'deny' })).toContain('forward rules');
    expect(backendSupportsRule('firewalld', { ...forward, inInterface: null, outInterface: null })).toContain(
      'forward rules',
    );
    expect(backendSupportsRule('firewalld', { ...linkAccept, inInterface: 'dic-0a1b2c3d' })).toBeNull();
    expect(backendSupportsRule('nftables', linkAccept)).toBeNull();
  });
});
