import { FIREWALLD_LIST_ALL, RULE_ID, detectOutput } from './__fixtures__/network-detect.fixtures';
import { buildNftFirewallFile } from './network-manager-firewall.utils';
import {
  buildFirewallRuleList,
  buildInterfaceList,
  buildMasqueradeList,
  buildRouteList,
  collectStateEntries,
  parseNetworkHostState,
  resolveRulesBackend,
  routeMatches,
  type ManagedEntryRow,
} from './network-manager-overview.utils';
import type { NetworkFirewallRuleSpec } from './network-manager-validation.utils';

const SSH: NetworkFirewallRuleSpec = {
  action: 'allow',
  protocol: 'tcp',
  portFrom: 22,
  portTo: 22,
  source: null,
  family: 'both',
  comment: 'SSH',
};
const MISSING_ID = '9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a';

describe('network-manager-overview.utils', () => {
  it('parses the whole detection output', () => {
    const state = parseNetworkHostState(detectOutput({ docker: 'yes', pending: `${RULE_ID}.rolledback` }));

    expect(state).toMatchObject({
      os: 'ubuntu 24.04 debian',
      toolingInstalled: true,
      activeBackend: 'ufw',
      defaultBackend: 'ufw',
      primaryInterface: 'eth0',
      dockerDetected: true,
      sshPorts: [22],
      forwarding: { ipv4: false, ipv6: false },
      networkStack: ['netplan', 'systemd-networkd', 'cloud-init'],
      nftTables: ['ip filter', 'ip6 filter'],
      rolledBackChangeIds: [RULE_ID],
    });
  });

  it('merges ufw rules: Decabill rules once (v6 copy folded), host rules read-only, missing rules flagged', () => {
    const state = parseNetworkHostState(detectOutput());
    const rules = buildFirewallRuleList(state, [
      { id: RULE_ID, backend: 'ufw', spec: SSH, isProtected: true },
      { id: MISSING_ID, backend: 'ufw', spec: { ...SSH, portFrom: 8080, portTo: 8080 }, isProtected: false },
      { id: 'other', backend: 'firewalld', spec: SSH, isProtected: false },
    ]);

    expect(rules.map((rule) => rule.id)).toEqual([RULE_ID, 'native-2', 'native-3', 'native-5', MISSING_ID]);
    expect(rules[0]).toMatchObject({ managed: true, protected: true, missing: false, port: '22' });
    expect(rules[1]).toMatchObject({ managed: false, action: 'allow', protocol: 'tcp', port: '80,443', source: null });
    expect(rules[2]).toMatchObject({ action: 'deny', port: '5432', protocol: 'any', source: '192.0.2.0/24' });
    expect(rules[4]).toMatchObject({ managed: true, missing: true, port: '8080' });
  });

  it('merges firewalld zone services, ports and rich rules', () => {
    const state = parseNetworkHostState(
      detectOutput({ fw: 'firewalld installed active', firewalld: FIREWALLD_LIST_ALL, ufwn: '', ufw: '' }),
    );
    const rules = buildFirewallRuleList(state, [
      { id: RULE_ID, backend: 'firewalld', spec: { ...SSH, portFrom: 8080, portTo: 8080 }, isProtected: false },
    ]);

    expect(rules[0]).toMatchObject({ id: RULE_ID, managed: true, missing: false });
    expect(rules.filter((rule) => !rule.managed).map((rule) => rule.raw)).toEqual([
      'service cockpit',
      'service dhcpv6-client',
      'service ssh',
      'port 443/tcp',
      'port 51820/udp',
      'rule family="ipv4" source address="192.0.2.0/24" drop',
    ]);
    expect(rules.find((rule) => rule.raw.includes('192.0.2.0'))).toMatchObject({ action: 'deny', family: 'ipv4' });
  });

  it('lists the nftables protected rule and flags rules missing from the table', () => {
    const state = parseNetworkHostState(
      detectOutput({
        fw: 'nftables installed active',
        nft: `table inet decabill {\n  chain input {\n    tcp dport 443 accept comment "decabill:${RULE_ID}"\n  }\n}`,
        ufwn: '',
      }),
    );
    const rules = buildFirewallRuleList(state, [
      { id: RULE_ID, backend: 'nftables', spec: SSH, isProtected: false },
      { id: MISSING_ID, backend: 'nftables', spec: SSH, isProtected: false },
    ]);

    expect(rules.map((rule) => [rule.id, rule.protected, rule.missing])).toEqual([
      ['protected', true, false],
      [RULE_ID, false, false],
      [MISSING_ID, false, true],
    ]);
  });

  it('lists Decabill rules as they are when no firewall is active', () => {
    const state = parseNetworkHostState(detectOutput({ fw: 'ufw installed inactive', ufwn: 'Status: inactive' }));

    expect(buildFirewallRuleList(state, [{ id: RULE_ID, backend: 'ufw', spec: SSH, isProtected: true }])).toEqual([
      expect.objectContaining({ id: RULE_ID, managed: true, missing: false }),
    ]);
  });

  it('marks managed and protected addresses and routes', () => {
    const state = parseNetworkHostState(detectOutput());
    const entries: ManagedEntryRow[] = [
      { id: 'a1', kind: 'address', spec: { interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' } },
      {
        id: 'r1',
        kind: 'route',
        spec: { destination: '10.20.0.0/16', gateway: '10.0.0.1', interface: null, metric: null, family: 'ipv4' },
      },
      { id: 'm1', kind: 'masquerade', spec: { interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' } },
      { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' } },
    ];
    const interfaces = buildInterfaceList(state, entries);
    const eth0 = interfaces.find((iface) => iface.name === 'eth0');

    expect(eth0?.primary).toBe(true);
    expect(eth0?.addresses.map((address) => [address.address, address.managed, address.protected])).toEqual([
      ['203.0.113.10', false, true],
      ['203.0.113.99', true, false],
      ['2001:db8:1::1', false, true],
      ['fe80::9400:3ff:feaa:bbcc', false, false],
    ]);
    expect(interfaces.find((iface) => iface.name === 'enp7s0')?.addresses[0].protected).toBe(false);

    const routes = buildRouteList(state, entries);

    expect(routes.find((route) => route.destination === '10.20.0.0/16')).toMatchObject({
      managed: true,
      entryId: 'r1',
    });
    expect(routes.filter((route) => route.managed)).toHaveLength(1);
    expect(buildMasqueradeList(entries)).toEqual([
      { id: 'm1', interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' },
    ]);
    expect(collectStateEntries(entries)).toMatchObject({ forwarding: { ipv4: true, ipv6: false } });
  });

  it('matches host routes without a /32 suffix', () => {
    expect(
      routeMatches(
        { destination: '198.51.100.7/32', gateway: null, interface: 'eth0', metric: null, family: 'ipv4' },
        {
          destination: '198.51.100.7',
          gateway: null,
          device: 'eth0',
          metric: null,
          protocol: 'boot',
          scope: 'link',
          family: 'ipv4',
        },
      ),
    ).toBe(true);
  });

  describe('rules of a firewall that is off', () => {
    it('picks the active backend, else the one holding Decabill rules, else the installed default', () => {
      const off = parseNetworkHostState(
        detectOutput({ fw: 'ufw installed inactive\nnftables installed inactive', ufwn: '' }),
      );

      expect(resolveRulesBackend(parseNetworkHostState(detectOutput()), [{ backend: 'nftables' }])).toBe('ufw');
      expect(resolveRulesBackend(off, [{ backend: 'ufw' }, { backend: 'nftables' }])).toBe('nftables');
      expect(resolveRulesBackend(off, [{ backend: 'firewalld' }])).toBe('ufw');
      expect(resolveRulesBackend(parseNetworkHostState(detectOutput({ os: 'debian 13', fw: '' })), [])).toBeNull();
    });

    it('lists stored ufw rules (not in effect)', () => {
      const state = parseNetworkHostState(
        detectOutput({
          fw: 'ufw installed inactive',
          ufwn: '',
          ufwadded: `Added user rules (see 'ufw status' for running firewall):\nufw allow 22/tcp comment 'decabill:${RULE_ID} SSH'\nufw allow 80/tcp`,
        }),
      );
      const rules = buildFirewallRuleList(
        state,
        [
          { id: RULE_ID, backend: 'ufw', spec: SSH, isProtected: true },
          { id: MISSING_ID, backend: 'ufw', spec: { ...SSH, portFrom: 8080, portTo: 8080 }, isProtected: false },
        ],
        'ufw',
      );

      expect(rules.map((rule) => [rule.id, rule.managed, rule.missing, rule.inEffect])).toEqual([
        [RULE_ID, true, false, false],
        ['native-2', false, false, false],
        [MISSING_ID, true, true, false],
      ]);
      expect(rules[1]).toMatchObject({ port: '80', protocol: 'tcp', raw: 'ufw allow 80/tcp' });
    });

    it('lists the permanent firewalld configuration and the Decabill nftables file', () => {
      const firewalldOff = parseNetworkHostState(
        detectOutput({ fw: 'firewalld installed inactive', ufwn: '', firewalldoff: FIREWALLD_LIST_ALL }),
      );
      const managed = [
        { id: RULE_ID, backend: 'firewalld', spec: { ...SSH, portFrom: 8080, portTo: 8080 }, isProtected: false },
      ];

      expect(buildFirewallRuleList(firewalldOff, managed, 'firewalld')[0]).toMatchObject({
        id: RULE_ID,
        missing: false,
        inEffect: false,
      });

      const nftOff = parseNetworkHostState(
        detectOutput({
          fw: 'nftables installed inactive',
          ufwn: '',
          nftfile: buildNftFirewallFile({ rules: [{ id: RULE_ID, spec: SSH }], protectedPorts: [22] }),
        }),
      );

      expect(
        buildFirewallRuleList(
          nftOff,
          [{ id: RULE_ID, backend: 'nftables', spec: SSH, isProtected: false }],
          'nftables',
        ).map((rule) => [rule.id, rule.missing, rule.inEffect]),
      ).toEqual([
        ['protected', false, false],
        [RULE_ID, false, false],
      ]);
    });

    it('marks rules of the active firewall as in effect', () => {
      expect(
        buildFirewallRuleList(parseNetworkHostState(detectOutput()), [], 'ufw').every((rule) => rule.inEffect),
      ).toBe(true);
    });
  });
});
