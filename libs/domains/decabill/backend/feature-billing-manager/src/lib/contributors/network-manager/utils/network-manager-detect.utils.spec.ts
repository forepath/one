import { spawnSync } from 'child_process';

import {
  FIREWALLD_LIST_ALL,
  IP_ADDR_JSON,
  IP_ROUTE4_JSON,
  IP_ROUTE6_JSON,
  IP_RULE_JSON,
  RULE_ID,
  SS_OUTPUT,
  UFW_NUMBERED,
  UFW_VERBOSE,
  detectOutput,
} from './__fixtures__/network-detect.fixtures';
import {
  NETWORK_DETECT_SCRIPT,
  parseFirewallBackends,
  parseFirewalldListAll,
  parseIpAddrJson,
  parseIpRouteJson,
  parseIpRuleJson,
  parsePendingMarkers,
  parseSsListening,
  parseSshPorts,
  parseUfwAdded,
  parseUfwDefaultIncoming,
  parseUfwNumbered,
  resolveActiveFirewallBackend,
  resolveDefaultFirewallBackend,
  resolvePrimaryInterface,
  splitDetectSections,
} from './network-manager-detect.utils';

describe('network-manager-detect.utils', () => {
  it('is a valid read-only bash script', () => {
    const result = spawnSync('bash', ['-n'], { input: NETWORK_DETECT_SCRIPT, encoding: 'utf-8' });

    if (!result.error) expect(result.status).toBe(0);

    expect(NETWORK_DETECT_SCRIPT).not.toMatch(
      /\b(ufw (allow|deny|enable|disable|delete)|--add-|--remove-|ip (addr|route) (add|del|replace))\b/,
    );
  });

  it('splits sections and ignores unknown markers', () => {
    const sections = splitDetectSections(`junk\n@@os\nubuntu 24.04\n@@bogus\nx\n@@docker\nyes\n@@end\n`);

    expect(sections.os).toBe('ubuntu 24.04');
    expect(sections.docker).toBe('yes');
    expect(Object.keys(sections)).toEqual(['os', 'docker']);
    expect(splitDetectSections(detectOutput()).sshd).toBe('22');
  });

  it('parses interfaces with addresses and statistics', () => {
    const interfaces = parseIpAddrJson(IP_ADDR_JSON);

    expect(interfaces.map((iface) => iface.name)).toEqual(['lo', 'eth0', 'enp7s0']);
    expect(interfaces[0].loopback).toBe(true);
    expect(interfaces[1]).toMatchObject({ state: 'UP', mtu: 1500, rxBytes: 123456789, txPackets: 54321 });
    expect(interfaces[1].addresses[0]).toEqual({
      address: '203.0.113.10',
      prefixLength: 32,
      family: 'ipv4',
      scope: 'global',
      dynamic: true,
    });
    expect(parseIpAddrJson('not json')).toEqual([]);
  });

  it('parses unicast routes and policy rules', () => {
    const routes = [...parseIpRouteJson(IP_ROUTE4_JSON, 'ipv4'), ...parseIpRouteJson(IP_ROUTE6_JSON, 'ipv6')];

    expect(routes).toHaveLength(6);
    expect(routes[0]).toMatchObject({ destination: 'default', gateway: '172.31.1.1', device: 'eth0', metric: 100 });
    expect(routes.some((route) => route.destination === '192.0.2.0/24')).toBe(false);
    expect(resolvePrimaryInterface(routes)).toBe('eth0');
    expect(parseIpRuleJson(IP_RULE_JSON, 'ipv4')[1]).toEqual({
      priority: 100,
      selector: 'from 10.0.0.0/16',
      table: '200',
      family: 'ipv4',
    });
  });

  it('parses listening ports', () => {
    const ports = parseSsListening(SS_OUTPUT);

    expect(ports.find((port) => port.port === 22 && port.address === '0.0.0.0')).toEqual({
      protocol: 'tcp',
      port: 22,
      address: '0.0.0.0',
      process: 'sshd',
      public: true,
    });
    expect(ports.find((port) => port.port === 5432)?.public).toBe(false);
    expect(ports.find((port) => port.port === 53)?.public).toBe(false);
    expect(ports.find((port) => port.port === 51820)).toMatchObject({ protocol: 'udp', public: true });
    expect(ports.find((port) => port.port === 17443)?.process).toBe('node');
  });

  it('parses SSH ports with a default', () => {
    expect(parseSshPorts('22\n2222\n')).toEqual([22, 2222]);
    expect(parseSshPorts('')).toEqual([22]);
  });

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

  it('parses change markers', () => {
    const id = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';

    expect(parsePendingMarkers(`${id}.pending\n${RULE_ID}.rolledback\n${id}.confirmed\nfoo.pending\n`)).toEqual({
      pending: [id],
      rolledBack: [RULE_ID],
      confirmed: [id],
    });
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

    expect(parseUfwAdded(raw)).toEqual([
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
});
