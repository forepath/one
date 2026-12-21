import { spawnSync } from 'child_process';

import {
  backendSupportsRule,
  buildFirewalldAddCommand,
  buildFirewalldDeleteCommand,
  buildFirewalldOfflineAddCommand,
  buildFirewalldOfflineDeleteCommand,
  buildFirewalldRichRules,
  buildNftFirewallFile,
  buildNftRule,
  buildUfwAddCommand,
  buildUfwDeleteCommand,
  buildUfwRuleArgs,
  parseNftDecabillRuleIds,
} from './network-manager-firewall.utils';
import type { NetworkFirewallRuleSpec } from './network-manager-validation.utils';

const ID = '0b6f6c3e-8f3e-4a52-9f3a-0d6c1b2a3c4d';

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

describe('network-manager-firewall.utils', () => {
  it('builds ufw commands', () => {
    expect(buildUfwRuleArgs(rule())).toBe('allow proto tcp from any to any port 443');
    expect(buildUfwRuleArgs(rule({ portFrom: 8000, portTo: 8100, source: '10.0.0.0/8', family: 'ipv4' }))).toBe(
      'allow proto tcp from 10.0.0.0/8 to any port 8000:8100',
    );
    expect(
      buildUfwRuleArgs(rule({ action: 'reject', protocol: 'any', portFrom: null, portTo: null, family: 'ipv6' })),
    ).toBe('reject from ::/0 to any');
    expect(buildUfwAddCommand(rule(), ID)).toBe(
      `ufw allow proto tcp from any to any port 443 comment 'decabill:${ID} HTTPS'`,
    );
    expect(buildUfwDeleteCommand(rule())).toBe('ufw delete allow proto tcp from any to any port 443 || true');
    expect(bashSyntaxError(buildUfwAddCommand(rule({ comment: "it's" }), ID))).toBeNull();
    expect(backendSupportsRule('ufw', rule({ protocol: 'icmp', portFrom: null, portTo: null }))).not.toBeNull();
    expect(backendSupportsRule('firewalld', rule({ protocol: 'icmp', portFrom: null, portTo: null }))).toBeNull();
  });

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

  it('builds the nftables table with protected ports first', () => {
    expect(buildNftRule(rule({ source: '10.0.0.0/8', family: 'ipv4' }), ID)).toBe(
      `ip saddr 10.0.0.0/8 tcp dport 443 accept comment "decabill:${ID}"`,
    );
    expect(
      buildNftRule(rule({ family: 'ipv6', protocol: 'udp', portFrom: 1000, portTo: 2000, action: 'deny' }), null),
    ).toBe('meta nfproto ipv6 udp dport 1000-2000 drop');
    expect(buildNftRule(rule({ protocol: 'icmp', portFrom: null, portTo: null, action: 'reject' }), null)).toBe(
      'meta l4proto { icmp, ipv6-icmp } reject',
    );

    const file = buildNftFirewallFile({ rules: [{ id: ID, spec: rule() }], protectedPorts: [22, 17443, 22, 0] });

    expect(file).toContain('policy drop;');
    expect(file).not.toContain('meta l4proto { icmp, ipv6-icmp } accept');
    expect(file.indexOf(`decabill:${ID}`)).toBeLessThan(file.indexOf('icmp type echo-request accept'));
    expect(file).toContain('tcp dport { 22, 17443 } accept comment "decabill:protected"');
    expect(file.indexOf('decabill:protected')).toBeLessThan(file.indexOf(`decabill:${ID}`));
    expect(file.startsWith('#!/usr/sbin/nft -f\n')).toBe(true);
    expect(parseNftDecabillRuleIds(file)).toEqual([ID]);
  });
});
