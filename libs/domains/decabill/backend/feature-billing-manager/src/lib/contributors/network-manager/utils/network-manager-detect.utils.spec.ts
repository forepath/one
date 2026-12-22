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
  cidrContainsAddress,
  isPrivateAddress,
  networkOfAddress,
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
import { clearNetworkInterfaceOwners, registerNetworkInterfaceOwner } from './network-manager-interface-owners.utils';
import { parseNetworkHostState, withProviderPrivateIp } from './network-manager-overview.utils';

describe('network-manager-detect.utils', () => {
  it('probes firewalld once through systemd (firewall-cmd --state blocks ~10 s while firewalld is stopped)', () => {
    expect(NETWORK_DETECT_SCRIPT).not.toContain('firewall-cmd --state');
    expect(NETWORK_DETECT_SCRIPT.match(/systemctl is-active --quiet firewalld/g)).toHaveLength(1);
  });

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

  describe('private networks', () => {
    afterEach(() => clearNetworkInterfaceOwners());

    it('classifies the Hetzner private network (/32 on the interface, subnet from the route)', () => {
      const state = parseNetworkHostState(detectOutput());

      expect(state.privateNetworks).toEqual([
        {
          interface: 'enp7s0',
          cidr: '10.0.0.0/16',
          address: '10.0.0.2',
          family: 'ipv4',
          source: 'address',
          providerMatch: false,
        },
        {
          interface: 'enp7s0',
          cidr: '10.20.0.0/16',
          address: null,
          family: 'ipv4',
          source: 'route',
          providerMatch: false,
        },
      ]);
      expect(withProviderPrivateIp(state, '10.0.0.2').privateNetworks[0].providerMatch).toBe(true);
    });

    it('ignores the primary interface, public and link-local addresses, virtual and owned interfaces', () => {
      registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');

      const iface = (name: string, local: string, prefixlen: number, family = 'inet') => ({
        ifname: name,
        flags: ['UP'],
        operstate: 'UP',
        addr_info: [{ family, local, prefixlen, scope: 'global' }],
      });
      const state = parseNetworkHostState(
        detectOutput({
          addr: JSON.stringify([
            iface('eth0', '10.1.0.5', 24),
            iface('docker0', '172.17.0.1', 16),
            iface('dic-0a1b2c3d', '10.200.0.1', 32),
            iface('eth1', '192.168.10.4', 24),
            iface('eth2', '198.51.100.20', 24),
            iface('eth3', 'fd12:3456:789a::4', 64, 'inet6'),
          ]),
          route4: JSON.stringify([{ dst: 'default', gateway: '10.1.0.1', dev: 'eth0' }]),
          route6: '[]',
        }),
      );

      expect(state.privateNetworks.map((network) => [network.interface, network.cidr])).toEqual([
        ['eth1', '192.168.10.0/24'],
        ['eth3', 'fd12:3456:789a::/64'],
      ]);
      // The provider's private IP is included even on an interface that would be ignored.
      expect(
        withProviderPrivateIp(state, '172.17.0.1').privateNetworks.find((network) => network.providerMatch),
      ).toMatchObject({ interface: 'docker0', cidr: '172.17.0.0/16' });
    });

    it('computes networks and containment (IPv4, IPv6, CGNAT)', () => {
      expect(networkOfAddress('10.0.3.7', 16)).toBe('10.0.0.0/16');
      expect(networkOfAddress('2001:db8:1:2::5', 64)).toBe('2001:db8:1:2::/64');
      expect(cidrContainsAddress('100.64.0.0/10', '100.127.255.1')).toBe(true);
      expect(cidrContainsAddress('100.64.0.0/10', '100.128.0.1')).toBe(false);
      expect(isPrivateAddress('fd00::1')).toBe(true);
      expect(isPrivateAddress('172.32.0.1')).toBe(false);
    });
  });
});
