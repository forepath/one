import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import {
  formatRulePort,
  interfaceMatches,
  ruleAllowsProtectedPort,
  ruleBlocksProtectedPort,
} from './protected-ports.utils';

describe('protected ports', () => {
  it('detects rules that block or open protected ports', () => {
    const rule = (overrides: Partial<NetworkFirewallRuleSpec>): NetworkFirewallRuleSpec => ({
      action: 'deny',
      protocol: 'tcp',
      portFrom: 20,
      portTo: 30,
      source: null,
      family: 'both',
      comment: '',
      ...overrides,
    });

    expect(ruleBlocksProtectedPort(rule({}), [22, 17443])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ source: '10.0.0.0/8' }), [22])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ portFrom: null, portTo: null, protocol: 'any' }), [22])).toBe(true);
    expect(ruleBlocksProtectedPort(rule({ protocol: 'udp' }), [22])).toBe(false);
    expect(ruleBlocksProtectedPort(rule({ portFrom: 80, portTo: 80 }), [22])).toBe(false);
    expect(ruleBlocksProtectedPort(rule({ action: 'allow' }), [22])).toBe(false);
    expect(ruleAllowsProtectedPort(rule({ action: 'allow' }), [22])).toBe(true);
    expect(ruleAllowsProtectedPort(rule({ action: 'allow', source: '10.0.0.0/8' }), [22])).toBe(false);
    expect(formatRulePort(rule({}))).toBe('20-30');
    expect(formatRulePort(rule({ portFrom: 80, portTo: 80 }))).toBe('80');
  });

  it('protects SSH matches names and wildcards of interfaces', () => {
    expect(interfaceMatches('dic-*', 'dic-0a1b2c3d')).toBe(true);
    expect(interfaceMatches('dic-*', 'eth0')).toBe(false);
    expect(interfaceMatches('eth0', 'eth0')).toBe(true);
    expect(interfaceMatches(null, 'eth0')).toBe(true);
  });

  it('protects SSH only on the primary interface and never in the forward chain', () => {
    const deny: NetworkFirewallRuleSpec = {
      action: 'deny',
      protocol: 'tcp',
      portFrom: 22,
      portTo: 22,
      source: null,
      family: 'both',
      comment: '',
    };

    expect(ruleBlocksProtectedPort(deny, [22], 'eth0')).toBe(true);
    expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'eth0' }, [22], 'eth0')).toBe(true);
    expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'eth*' }, [22], 'eth0')).toBe(true);
    expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'enp7s0' }, [22], 'eth0')).toBe(false);
    // Unknown primary interface: conservative.
    expect(ruleBlocksProtectedPort({ ...deny, inInterface: 'enp7s0' }, [22], null)).toBe(true);
    expect(ruleBlocksProtectedPort({ ...deny, chain: 'forward' }, [22], 'eth0')).toBe(false);
    expect(ruleAllowsProtectedPort({ ...deny, action: 'allow', inInterface: 'enp7s0' }, [22])).toBe(false);
  });
});
