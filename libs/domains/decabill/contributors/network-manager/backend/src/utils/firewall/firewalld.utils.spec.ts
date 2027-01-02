import { spawnSync } from 'node:child_process';

import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import {
  buildFirewalldAddCommand,
  buildFirewalldDeleteCommand,
  buildFirewalldOfflineAddCommand,
  buildFirewalldOfflineDeleteCommand,
  buildFirewalldRichRules,
  describeFirewalldRule,
  firewalldRuleKind,
} from './firewalld.utils';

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

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

describe('firewalld', () => {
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
  const gre = rule({ protocol: 'gre', portFrom: null, portTo: null, source: '198.51.100.7/32', family: 'ipv4' });
  const esp = rule({ protocol: 'esp', portFrom: null, portTo: null, comment: '' });
  const toDestination = rule({ destination: '10.0.0.2/32', family: 'ipv4', comment: '' });

  it('builds firewalld rich rules', () => {
    expect(buildFirewalldRichRules(rule())).toEqual(['rule port port="443" protocol="tcp" accept']);
    expect(buildFirewalldRichRules(rule({ action: 'deny', source: '192.0.2.0/24', family: 'ipv4' }))).toEqual([
      'rule family="ipv4" source address="192.0.2.0/24" port port="443" protocol="tcp" drop',
    ]);
    expect(buildFirewalldRichRules(rule({ protocol: 'icmp', portFrom: null, portTo: null, action: 'reject' }))).toEqual(
      ['rule family="ipv4" protocol value="icmp" reject', 'rule family="ipv6" protocol value="ipv6-icmp" reject'],
    );
    expect(buildFirewalldAddCommand(rule())).toContain(
      '--add-rich-rule=\'rule port port="443" protocol="tcp" accept\'',
    );
    expect(buildFirewalldDeleteCommand(rule())).toContain('--remove-rich-rule=');
    expect(bashSyntaxError(buildFirewalldAddCommand(rule({ source: '2001:db8::/32', family: 'ipv6' })))).toBeNull();
    expect(buildFirewalldOfflineAddCommand(rule())).toBe(
      `firewall-offline-cmd -q --add-rich-rule='rule port port="443" protocol="tcp" accept'`,
    );
    expect(buildFirewalldOfflineDeleteCommand(rule())).toContain('--remove-rich-rule=');
    expect(buildFirewalldOfflineAddCommand(rule())).not.toContain('--reload');
  });

  it('gives match-all firewalld rich rules an explicit destination per family (an element-less rule is INVALID_RULE)', () => {
    const all = {
      action: 'allow',
      protocol: 'any',
      portFrom: null,
      portTo: null,
      source: null,
      family: 'both',
      comment: '',
    };

    expect(buildFirewalldRichRules(all as never)).toEqual([
      'rule family="ipv4" destination address="0.0.0.0/0" accept',
      'rule family="ipv6" destination address="::/0" accept',
    ]);
    expect(buildFirewalldRichRules({ ...all, family: 'ipv4' } as never)).toEqual([
      'rule family="ipv4" destination address="0.0.0.0/0" accept',
    ]);
    expect(buildFirewalldRichRules({ ...all, source: '10.0.0.0/8' } as never)).toEqual([
      'rule source address="10.0.0.0/8" accept',
    ]);
  });

  it('translates to firewalld (Decabill zone for interfaces, policies for forward rules, protocol gre / esp)', () => {
    const linkExact = { ...linkAccept, inInterface: 'dic-0a1b2c3d' };
    const forwardExact = { ...forward, inInterface: 'dic-0a1b2c3d', outInterface: 'enp7s0' };

    expect(firewalldRuleKind(linkExact)).toBe('zone-interface');
    expect(firewalldRuleKind(forwardExact)).toBe('forward-out');
    expect(firewalldRuleKind({ ...forwardExact, inInterface: null })).toBe('forward-in');
    expect(firewalldRuleKind(wgPort)).toBe('rich');

    expect(buildFirewalldAddCommand(linkExact)).toBe(
      [
        'firewall-cmd --permanent --info-zone=decabill-ic > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-zone=decabill-ic && firewall-cmd -q --permanent --zone=decabill-ic --set-target=ACCEPT; }',
        'firewall-cmd -q --permanent --zone=decabill-ic --add-interface=dic-0a1b2c3d',
        'firewall-cmd -q --reload',
      ].join('\n'),
    );
    expect(buildFirewalldDeleteCommand(linkExact)).toBe(
      [
        'firewall-cmd -q --permanent --zone=decabill-ic --remove-interface=dic-0a1b2c3d || true',
        'firewall-cmd -q --reload',
      ].join('\n'),
    );
    expect(buildFirewalldAddCommand(forwardExact)).toBe(
      [
        'firewall-cmd --permanent --info-zone=decabill-ic > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-zone=decabill-ic && firewall-cmd -q --permanent --zone=decabill-ic --set-target=ACCEPT; }',
        'firewall-cmd --permanent --info-policy=decabill-ic-fwd > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-policy=decabill-ic-fwd && firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-ingress-zone=decabill-ic && firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-egress-zone=ANY && firewall-cmd -q --permanent --policy=decabill-ic-fwd --set-target=CONTINUE; }',
        'firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-rich-rule=\'rule family="ipv4" destination address="0.0.0.0/0" accept\'',
        'firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-rich-rule=\'rule family="ipv6" destination address="::/0" accept\'',
        'firewall-cmd -q --reload',
      ].join('\n'),
    );
    expect(buildFirewalldAddCommand({ ...forwardExact, inInterface: null })).toContain(
      '--policy=decabill-ic-rev --add-ingress-zone=ANY',
    );
    expect(buildFirewalldOfflineAddCommand(linkExact)).toContain(
      'firewall-offline-cmd -q --zone=decabill-ic --add-interface=dic-0a1b2c3d',
    );
    expect(buildFirewalldOfflineDeleteCommand(forwardExact)).toBe(
      [
        'firewall-offline-cmd -q --policy=decabill-ic-fwd --remove-rich-rule=\'rule family="ipv4" destination address="0.0.0.0/0" accept\' || true',
        'firewall-offline-cmd -q --policy=decabill-ic-fwd --remove-rich-rule=\'rule family="ipv6" destination address="::/0" accept\' || true',
      ].join('\n'),
    );
    expect(buildFirewalldRichRules(gre)).toEqual([
      'rule family="ipv4" source address="198.51.100.7/32" protocol value="gre" accept',
    ]);
    expect(buildFirewalldRichRules(esp)).toEqual(['rule protocol value="esp" accept']);
    expect(buildFirewalldRichRules(toDestination)).toEqual([
      'rule family="ipv4" destination address="10.0.0.2/32" port port="443" protocol="tcp" accept',
    ]);
    expect(describeFirewalldRule(linkExact)).toEqual(['zone decabill-ic interface dic-0a1b2c3d']);
    expect(bashSyntaxError(buildFirewalldAddCommand(forwardExact))).toBeNull();
    expect(bashSyntaxError(buildFirewalldOfflineAddCommand(forwardExact))).toBeNull();
  });
});
