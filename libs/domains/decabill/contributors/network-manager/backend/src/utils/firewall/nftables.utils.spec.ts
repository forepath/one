import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import { buildNftFirewallFile, buildNftRule, parseNftDecabillRuleIds } from './nftables.utils';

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

describe('nftables', () => {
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
  const gre = rule({ protocol: 'gre', portFrom: null, portTo: null, source: '198.51.100.7/32', family: 'ipv4' });
  const esp = rule({ protocol: 'esp', portFrom: null, portTo: null, comment: '' });
  const toDestination = rule({ destination: '10.0.0.2/32', family: 'ipv4', comment: '' });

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

  it('translates to nftables (iifname / oifname wildcards, l4proto gre / esp, daddr)', () => {
    expect(buildNftRule(linkAccept, ID)).toBe(`iifname "dic-*" accept comment "decabill:${ID}"`);
    expect(buildNftRule(forward, null)).toBe('iifname "dic-*" oifname "dic-*" accept');
    expect(buildNftRule(gre, null)).toBe('ip saddr 198.51.100.7/32 meta l4proto gre accept');
    expect(buildNftRule(esp, null)).toBe('meta l4proto esp accept');
    expect(buildNftRule(toDestination, null)).toBe('ip daddr 10.0.0.2/32 tcp dport 443 accept');
    expect(buildNftRule(rule({ destination: '2001:db8::/64', family: 'ipv6' }), null)).toBe(
      'ip6 daddr 2001:db8::/64 tcp dport 443 accept',
    );
  });

  it('puts forward rules into a forward chain with policy accept (only when there are any)', () => {
    const file = buildNftFirewallFile({
      rules: [
        { id: ID, spec: linkAccept },
        { id: '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e', spec: forward },
      ],
      protectedPorts: [22],
    });

    expect(file).toBe(
      [
        '#!/usr/sbin/nft -f',
        '# Managed by Decabill (Network Manager). Changes made here are overwritten.',
        'table inet decabill {}',
        'delete table inet decabill',
        'table inet decabill {',
        '  chain input {',
        '    type filter hook input priority 0; policy drop;',
        '    ct state established,related accept',
        '    ct state invalid drop',
        '    iif lo accept',
        '    icmp type { destination-unreachable, time-exceeded, parameter-problem } accept',
        '    icmpv6 type { destination-unreachable, packet-too-big, time-exceeded, parameter-problem, nd-router-solicit, nd-router-advert, nd-neighbor-solicit, nd-neighbor-advert } accept',
        '    tcp dport { 22 } accept comment "decabill:protected"',
        `    iifname "dic-*" accept comment "decabill:${ID}"`,
        '    icmp type echo-request accept',
        '    icmpv6 type echo-request accept',
        '  }',
        '  chain forward {',
        '    type filter hook forward priority 0; policy accept;',
        '    iifname "dic-*" oifname "dic-*" accept comment "decabill:1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e"',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    expect(file).not.toContain('hook forward priority 0; policy drop');
    expect(parseNftDecabillRuleIds(file)).toEqual([ID, '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e']);
    expect(buildNftFirewallFile({ rules: [{ id: ID, spec: linkAccept }], protectedPorts: [22] })).not.toContain(
      'chain forward',
    );
  });
});
