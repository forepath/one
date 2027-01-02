import { spawnSync } from 'node:child_process';

import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import { backendSupportsRule } from './firewall-backends.utils';
import { buildFirewalldAddCommand } from './firewalld.utils';
import { buildUfwAddCommand, buildUfwDeleteCommand, buildUfwRuleArgs } from './ufw.utils';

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

describe('ufw', () => {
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

  it('translates to ufw (in on / out on with + wildcards, route rules, proto gre / esp, to <destination>)', () => {
    expect(buildUfwAddCommand(linkAccept, ID)).toBe(`ufw allow in on dic-+ from any to any comment 'decabill:${ID}'`);
    expect(buildUfwAddCommand(forward, ID)).toBe(
      `ufw route allow in on dic-+ out on dic-+ from any to any comment 'decabill:${ID}'`,
    );
    expect(buildUfwDeleteCommand(forward)).toBe(
      'ufw route delete allow in on dic-+ out on dic-+ from any to any || true',
    );
    expect(buildUfwRuleArgs(wgPort)).toBe('allow proto udp from 198.51.100.7/32 to any port 51820');
    expect(buildUfwRuleArgs(gre)).toBe('allow proto gre from 198.51.100.7/32 to any');
    expect(buildUfwRuleArgs(esp)).toBe('allow proto esp from any to any');
    expect(buildUfwRuleArgs(toDestination)).toBe('allow proto tcp from 0.0.0.0/0 to 10.0.0.2/32 port 443');
    expect(buildUfwRuleArgs(rule({ inInterface: 'enp7s0', source: '10.0.0.0/16', family: 'ipv4' }))).toBe(
      'allow in on enp7s0 proto tcp from 10.0.0.0/16 to any port 443',
    );
    expect(bashSyntaxError(buildUfwAddCommand(forward, ID))).toBeNull();
    expect(backendSupportsRule('ufw', forward)).toBeNull();
  });

  it('keeps the commands of plain input rules unchanged', () => {
    expect(buildUfwAddCommand(rule(), ID)).toBe(
      `ufw allow proto tcp from any to any port 443 comment 'decabill:${ID} HTTPS'`,
    );
    expect(buildFirewalldAddCommand(rule())).toBe(
      `firewall-cmd -q --permanent --add-rich-rule='rule port port="443" protocol="tcp" accept'\nfirewall-cmd -q --reload`,
    );
  });
});
