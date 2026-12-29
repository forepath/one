import { FIREWALLD_LIST_ALL, RULE_ID, detectOutput } from './__fixtures__/network-detect.fixtures';
import { buildNftFirewallFile } from './network-manager-firewall.utils';
import { clearNetworkInterfaceOwners, registerNetworkInterfaceOwner } from './network-manager-interface-owners.utils';
import {
  buildFirewallRuleList,
  buildForwardingOwners,
  buildInterfaceList,
  buildMasqueradeList,
  buildRouteList,
  collectStateEntries,
  parseNetworkHostState,
  resolveRouteOwner,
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

  it('shows routes of another module as its own, except the ones added by hand', () => {
    registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');

    const route = (destination: string, device: string, gateway: string | null = null) => ({
      destination,
      device,
      gateway,
      metric: null,
      protocol: 'boot',
      scope: null,
      family: 'ipv4' as const,
    });
    const state = {
      ...parseNetworkHostState(detectOutput()),
      routes: [
        route('default', 'eth0', '172.31.1.1'),
        route('10.200.0.0/24', 'dic-44e4df8b'),
        route('10.201.0.0/24', 'dic-44e4df8b', '10.200.0.2'),
      ],
    };
    const spec = { destination: '10.201.0.0/24', gateway: '10.200.0.2', interface: 'dic-44e4df8b' };
    const list = buildRouteList(state, [{ id: 'r1', kind: 'route', spec: { ...spec, metric: null, family: 'ipv4' } }]);

    expect(list.map((entry) => [entry.managed, entry.owner?.module ?? null])).toEqual([
      [false, null],
      [false, 'interconnect'],
      [true, null],
    ]);

    const owner = (input: Partial<typeof spec> & { destination: string }) =>
      resolveRouteOwner({ gateway: null, interface: null, metric: null, family: 'ipv4', ...input }, state)?.module ??
      null;

    expect(owner({ destination: '10.9.0.0/16', interface: 'dic-44e4df8b' })).toBe('interconnect');
    expect(owner({ destination: '10.9.0.0/16', gateway: '10.200.0.7' })).toBe('interconnect');
    expect(owner({ destination: '10.201.0.0/24', interface: 'eth0' })).toBe('interconnect');
    expect(owner({ destination: '10.9.0.0/16', gateway: '172.31.1.1' })).toBeNull();
    expect(owner({ destination: '10.9.0.0/16', interface: 'eth0' })).toBeNull();
    clearNetworkInterfaceOwners();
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
      { id: 'm1', interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4', owner: null },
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

  describe('owned rows', () => {
    const IC = { module: 'interconnect', label: 'Interconnect' };
    const LINK_ACCEPT: NetworkFirewallRuleSpec = {
      action: 'allow',
      protocol: 'any',
      portFrom: null,
      portTo: null,
      source: null,
      family: 'both',
      comment: '',
      chain: 'input',
      inInterface: 'dic-0a1b2c3d',
      outInterface: null,
      destination: null,
    };
    const FORWARD: NetworkFirewallRuleSpec = {
      ...LINK_ACCEPT,
      chain: 'forward',
      inInterface: 'dic-0a1b2c3d',
      outInterface: 'enp7s0',
    };

    afterEach(() => clearNetworkInterfaceOwners());

    it('exposes the owner, chain, interfaces and destination of managed rules', () => {
      const state = parseNetworkHostState(detectOutput({ fw: 'nftables installed active', ufwn: '' }));
      const rules = buildFirewallRuleList(state, [
        { id: RULE_ID, backend: 'nftables', spec: FORWARD, isProtected: false, owner: IC },
        { id: MISSING_ID, backend: 'nftables', spec: SSH, isProtected: false },
      ]);

      expect(rules[1]).toMatchObject({
        id: RULE_ID,
        owner: IC,
        chain: 'forward',
        direction: 'forward',
        inInterface: 'dic-0a1b2c3d',
        outInterface: 'enp7s0',
        destination: null,
        raw: `iifname "dic-0a1b2c3d" oifname "enp7s0" accept comment "decabill:${RULE_ID}"`,
      });
      expect(rules[2]).toMatchObject({ owner: null, chain: 'input', direction: 'in', inInterface: null });
    });

    it('checks owned firewalld rules against the Decabill zone and policies', () => {
      const state = parseNetworkHostState(
        detectOutput({
          fw: 'firewalld installed active',
          firewalld: FIREWALLD_LIST_ALL,
          fwzone: 'decabill-ic (active)\n  target: ACCEPT\n  interfaces: dic-0a1b2c3d',
          fwfwd:
            'decabill-ic-fwd (active)\n  target: CONTINUE\n  rich rules: \n\trule family="ipv4" destination address="0.0.0.0/0" accept\n\trule family="ipv6" destination address="::/0" accept',
          ufwn: '',
          ufw: '',
        }),
      );
      const rules = buildFirewallRuleList(state, [
        { id: RULE_ID, backend: 'firewalld', spec: LINK_ACCEPT, isProtected: false, owner: IC },
        { id: MISSING_ID, backend: 'firewalld', spec: FORWARD, isProtected: false, owner: IC },
        {
          id: 'gone',
          backend: 'firewalld',
          spec: { ...LINK_ACCEPT, inInterface: 'dic-99999999' },
          isProtected: false,
          owner: IC,
        },
      ]);

      expect(rules.slice(0, 3).map((rule) => [rule.id, rule.missing, rule.raw])).toEqual([
        [RULE_ID, false, 'zone decabill-ic interface dic-0a1b2c3d'],
        [
          MISSING_ID,
          false,
          'policy decabill-ic-fwd rule family="ipv4" destination address="0.0.0.0/0" accept\npolicy decabill-ic-fwd rule family="ipv6" destination address="::/0" accept',
        ],
        ['gone', true, 'zone decabill-ic interface dic-99999999'],
      ]);
    });

    it('reads interfaces and route rules of ufw status numbered', () => {
      const state = parseNetworkHostState(
        detectOutput({
          ufwn: [
            'Status: active',
            '[ 1] Anywhere on enp7s0           ALLOW IN    10.0.0.0/16',
            '[ 2] Anywhere on dic-+            ALLOW FWD   Anywhere on dic-+',
          ].join('\n'),
        }),
      );
      const rules = buildFirewallRuleList(state, []);

      expect(rules[0]).toMatchObject({ chain: 'input', inInterface: 'enp7s0', source: '10.0.0.0/16' });
      expect(rules[1]).toMatchObject({
        chain: 'forward',
        direction: 'forward',
        inInterface: 'dic-*',
        outInterface: 'dic-*',
        source: null,
      });
    });

    it('marks module interfaces by prefix and owned entries', () => {
      registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');

      const state = parseNetworkHostState(
        detectOutput({
          addr: JSON.stringify([
            { ifname: 'eth0', flags: ['UP'], operstate: 'UP', addr_info: [] },
            { ifname: 'dic-0a1b2c3d', flags: ['UP'], operstate: 'UNKNOWN', addr_info: [] },
          ]),
        }),
      );
      const entries: ManagedEntryRow[] = [
        { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, owner: IC },
        {
          id: 'm1',
          kind: 'masquerade',
          spec: { interface: 'eth0', source: '10.200.0.0/24', family: 'ipv4' },
          owner: IC,
        },
      ];

      expect(buildInterfaceList(state, entries).map((iface) => [iface.name, iface.owner])).toEqual([
        ['eth0', null],
        ['dic-0a1b2c3d', IC],
      ]);
      expect(buildForwardingOwners(entries)).toEqual({ ipv4: IC, ipv6: null });
      expect(buildMasqueradeList(entries)[0].owner).toEqual(IC);
    });
  });
});
