import { FIREWALLD_LIST_ALL, RULE_ID, UFW_NUMBERED, UFW_VERBOSE } from '../../testing/network-detect.testing';

import {
  parseFirewallBackends,
  parseFirewalldListAll,
  parseUfwAdded,
  parseUfwDefaultIncoming,
  parseUfwNumbered,
  resolveActiveFirewallBackend,
  resolveDefaultFirewallBackend,
} from './detect-firewall.utils';

describe('detection of firewalls', () => {
  it('parses firewall backends and picks the active and the default one', () => {
    const backends = parseFirewallBackends(
      'ufw installed active\nnftables installed inactive\niptables installed legacy\nbogus',
    );

    expect(backends).toEqual([
      { name: 'ufw', installed: true, active: true, detail: null },
      { name: 'nftables', installed: true, active: false, detail: null },
      { name: 'iptables', installed: true, active: false, detail: 'legacy' },
    ]);
    expect(resolveActiveFirewallBackend(backends)).toBe('ufw');
    expect(resolveActiveFirewallBackend([])).toBeNull();
    expect(resolveDefaultFirewallBackend('ubuntu 24.04 debian', backends)).toBe('ufw');
    expect(
      resolveDefaultFirewallBackend('rocky 9.5 rhel centos fedora', [
        { name: 'firewalld', installed: true, active: false, detail: null },
      ]),
    ).toBe('firewalld');
    expect(resolveDefaultFirewallBackend('debian 13', backends)).toBe('nftables');
  });

  it('parses ufw and firewalld listings', () => {
    const rules = parseUfwNumbered(UFW_NUMBERED);

    expect(rules).toHaveLength(5);
    expect(rules[0]).toMatchObject({ number: 1, to: '22/tcp', action: 'ALLOW', direction: 'IN', from: 'Anywhere' });
    expect(rules[0].comment).toBe(`decabill:${RULE_ID} SSH`);
    expect(rules[2]).toMatchObject({ to: '5432', action: 'DENY', from: '192.0.2.0/24', comment: null });
    expect(rules[3].v6).toBe(true);
    expect(parseUfwDefaultIncoming(UFW_VERBOSE)).toBe('deny');

    expect(parseFirewalldListAll(FIREWALLD_LIST_ALL)).toEqual({
      zone: 'public',
      target: 'default',
      interfaces: ['eth0'],
      services: ['cockpit', 'dhcpv6-client', 'ssh'],
      ports: ['443/tcp', '51820/udp'],
      richRules: [
        'rule port port="8080" protocol="tcp" accept',
        'rule family="ipv4" source address="192.0.2.0/24" drop',
      ],
      masquerade: false,
    });
    expect(parseFirewalldListAll('')).toBeNull();
  });

  it('parses the rules of an inactive ufw (ufw show added)', () => {
    const raw = [
      "Added user rules (see 'ufw status' for running firewall):",
      `ufw allow 443/tcp comment 'decabill:${RULE_ID} HTTPS'`,
      `ufw deny from 192.0.2.0/24 to any port 5432 proto tcp comment 'decabill:${RULE_ID}'`,
      'ufw allow 22/tcp',
      'ufw allow 60000:61000/udp',
      'ufw reject from 10.0.0.0/8',
    ].join('\n');

    expect(parseUfwAdded(raw)).toMatchObject([
      {
        line: `ufw allow 443/tcp comment 'decabill:${RULE_ID} HTTPS'`,
        action: 'allow',
        port: '443',
        protocol: 'tcp',
        source: null,
        comment: `decabill:${RULE_ID} HTTPS`,
      },
      {
        line: `ufw deny from 192.0.2.0/24 to any port 5432 proto tcp comment 'decabill:${RULE_ID}'`,
        action: 'deny',
        port: '5432',
        protocol: 'tcp',
        source: '192.0.2.0/24',
        comment: `decabill:${RULE_ID}`,
      },
      { line: 'ufw allow 22/tcp', action: 'allow', port: '22', protocol: 'tcp', source: null, comment: null },
      {
        line: 'ufw allow 60000:61000/udp',
        action: 'allow',
        port: '60000-61000',
        protocol: 'udp',
        source: null,
        comment: null,
      },
      {
        line: 'ufw reject from 10.0.0.0/8',
        action: 'reject',
        port: null,
        protocol: 'any',
        source: '10.0.0.0/8',
        comment: null,
      },
    ]);
  });

  it('parses ufw route rules, interfaces, gre / esp and destinations (ufw show added)', () => {
    const raw = [
      `ufw route allow in on dic-+ out on dic-+ from any to any comment 'decabill:${RULE_ID}'`,
      'ufw allow in on enp7s0 from 10.0.0.0/16 to any',
      'ufw allow proto gre from 198.51.100.7 to any',
      'ufw deny proto esp from any to 10.0.0.2',
    ].join('\n');

    expect(parseUfwAdded(raw)).toEqual([
      {
        line: `ufw route allow in on dic-+ out on dic-+ from any to any comment 'decabill:${RULE_ID}'`,
        action: 'allow',
        port: null,
        protocol: 'any',
        source: null,
        comment: `decabill:${RULE_ID}`,
        route: true,
        inInterface: 'dic-*',
        outInterface: 'dic-*',
        destination: null,
      },
      {
        line: 'ufw allow in on enp7s0 from 10.0.0.0/16 to any',
        action: 'allow',
        port: null,
        protocol: 'any',
        source: '10.0.0.0/16',
        comment: null,
        route: false,
        inInterface: 'enp7s0',
        outInterface: null,
        destination: null,
      },
      expect.objectContaining({ protocol: 'gre', source: '198.51.100.7', route: false }),
      expect.objectContaining({ action: 'deny', protocol: 'esp', destination: '10.0.0.2' }),
    ]);
  });

  it('parses the interfaces of the Decabill firewalld zone and the rich rules of a policy', () => {
    const zone = parseFirewalldListAll(
      ['decabill-ic (active)', '  target: ACCEPT', '  interfaces: dic-0a1b2c3d dic-4e5f6a7b', '  rich rules: '].join(
        '\n',
      ),
    );
    const policy = parseFirewalldListAll(
      [
        'decabill-ic-fwd (active)',
        '  priority: -1',
        '  target: CONTINUE',
        '  ingress-zones: decabill-ic',
        '  egress-zones: ANY',
        '  rich rules: ',
        '\trule accept',
      ].join('\n'),
    );

    expect(zone).toMatchObject({ zone: 'decabill-ic', target: 'ACCEPT', interfaces: ['dic-0a1b2c3d', 'dic-4e5f6a7b'] });
    expect(policy).toMatchObject({ zone: 'decabill-ic-fwd', interfaces: [], richRules: ['rule accept'] });
  });
});
