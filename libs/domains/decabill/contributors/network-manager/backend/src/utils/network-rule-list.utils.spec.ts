import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

import { detectOutput, FIREWALLD_LIST_ALL, RULE_ID } from '../testing/network-detect.testing';

import { parseNetworkHostState } from './detect/host-state.utils';
import { buildNftFirewallFile } from './firewall/nftables.utils';
import { buildFirewallRuleList, resolveRulesBackend } from './network-rule-list.utils';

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

describe('list of rules', () => {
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
});
