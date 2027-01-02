import { state } from '../../testing/interconnect-host-states.testing';

import { renderInterconnectPolicy } from './interconnect-policy.utils';
describe('interconnect-policy.utils', () => {
  describe('ports used by add-ons', () => {
    const peeringPolicy = [
      { peeringId: 'p1', interface: 'dic-99887766', allowedLocal: ['10.200.3.0/24'], allowedRemote: ['10.201.0.0/24'] },
    ];
    const use = {
      module: 'container-manager',
      members: ['10.200.3.1/32', '10.200.3.2/32'],
      ports: [
        { protocol: 'tcp' as const, portFrom: 2377, portTo: 2377 },
        { protocol: 'udp' as const, portFrom: 4789, portTo: 4789 },
      ],
      interfaces: ['dic-0a1b2c3d'],
      local: true,
      forwards: false,
    };
    const chain = (policy: string | null, name: string) => {
      const lines = (policy as string).split('\n').map((line) => line.trim());
      const from = lines.indexOf(`chain ${name} {`);

      return lines.slice(from + 2, lines.indexOf('}', from));
    };
    const at = (lines: string[], part: string) => lines.findIndex((line) => line.includes(part));

    it('come before the peering accepts and are closed for every other mesh interface', () => {
      const input = chain(renderInterconnectPolicy({ ...state, peeringPolicy, uses: [use] }), 'input');

      expect(input[2]).toMatch(
        /^iifname \S.*dic-0a1b2c3d.* ip saddr \{ 10\.200\.3\.1.*10\.200\.3\.2.*\} tcp dport 2377 accept/,
      );
      expect(input[4]).toMatch(/^iifname "dic-\*" tcp dport 2377 drop/);
      expect(input[5]).toMatch(/^iifname "dic-\*" udp dport 4789 drop/);
      expect(at(input, '"dic-99887766"')).toBe(6);
      // Without an address the drops cover IPv6 as well; only IPv4 is opened.
      expect(input.slice(2, 6).join(' ')).not.toContain('ip6');
    });

    it('open only on the interfaces of the network when the server is in two of them', () => {
      const second = {
        ...state.policy[0],
        networkId: 'n2',
        interfaces: ['dic-4e5f6a7b'],
        defaultPolicy: 'allow' as const,
      };
      const input = chain(
        renderInterconnectPolicy({
          ...state,
          policy: [{ ...state.policy[0], interfaces: ['dic-0a1b2c3d'] }, second],
          uses: [use, { ...use, module: 'other', interfaces: ['dic-4e5f6a7b'], ports: [use.ports[0]] }],
        }),
        'input',
      );
      const accepts = input.filter((line) => line.includes('dport 4789 accept'));

      expect(accepts).toHaveLength(1);
      expect(accepts[0]).toContain('dic-0a1b2c3d');
      expect(accepts[0]).not.toContain('dic-4e5f6a7b');
      expect(at(input, 'udp dport 4789 drop')).toBeLessThan(at(input, 'iifname "dic-4e5f6a7b" accept'));
      expect(input.map((line) => line.includes('dport 2377 accept')).lastIndexOf(true)).toBeLessThan(
        at(input, 'dport 2377 drop'),
      );
    });

    it('are passed on by a hub between the members only', () => {
      const policy = renderInterconnectPolicy({
        ...state,
        peeringPolicy,
        uses: [{ ...use, local: false, forwards: true }],
      });
      const forward = chain(policy, 'forward');

      expect(chain(policy, 'input').join('\n')).not.toContain('2377');
      expect(forward[2]).toMatch(/^iifname .*oifname .*ip saddr \{.*\} ip daddr \{.*\} tcp dport 2377 accept/);
      expect(forward[4]).toMatch(/^ip daddr \{.*\} tcp dport 2377 drop/);
      expect(at(forward, 'ip daddr { 10.200.3.1')).toBeLessThan(at(forward, '"dic-99887766"'));
    });

    it('change nothing for networks without uses', () => {
      expect(renderInterconnectPolicy({ ...state, peeringPolicy, uses: [] })).toBe(
        renderInterconnectPolicy({ ...state, peeringPolicy }),
      );
    });
  });

  describe('renderInterconnectPolicy', () => {
    it('filters only dic-* traffic with ordered rules and the default policy', () => {
      const policy = renderInterconnectPolicy(state) as string;
      const ifs = '{ "dic-0a1b2c3d", "dic-4e5f6a7b" }';

      expect(policy.startsWith('table inet decabill_ic {}\ndelete table inet decabill_ic\n')).toBe(true);
      expect(policy).toContain('type filter hook input priority 10; policy accept;');
      expect(policy).toContain('    iifname != "dic-*" accept');
      expect(policy).toContain('ct state established,related accept');
      expect(policy).toContain(`iifname ${ifs} ip saddr 10.200.3.2/32 tcp dport 443 accept comment "web"`);
      expect(policy).toContain(`iifname ${ifs} ip6 saddr fd12::2/128 tcp dport 443 accept comment "web"`);
      expect(policy).toContain(`iifname ${ifs} meta l4proto { icmp, ipv6-icmp } accept`);
      // A source of one family and a destination of the other never match: no rule.
      expect(policy).not.toContain('dport 1000-2000');
      expect(policy).toContain(`iifname ${ifs} oifname "dic-*" oifname != ${ifs} drop`);
      expect(policy).toContain(`    iifname ${ifs} drop\n    iifname "dic-*" drop`);
      expect(policy.indexOf('tcp dport 443')).toBeLessThan(policy.indexOf('l4proto { icmp'));
    });

    it('applies the rules and the default policy to traffic entering the mesh from other interfaces (gateways)', () => {
      const policy = renderInterconnectPolicy(state) as string;
      const ifs = '{ "dic-0a1b2c3d", "dic-4e5f6a7b" }';
      const forward = policy.slice(policy.indexOf('chain forward'));

      expect(forward).toContain(
        `iifname != "dic-*" oifname ${ifs} ip saddr 10.200.3.2/32 tcp dport 443 accept comment "web"`,
      );
      expect(forward).toContain(`    iifname != "dic-*" oifname ${ifs} drop`);
      expect(forward.indexOf('ct state established,related accept')).toBeLessThan(
        forward.indexOf(`iifname != "dic-*" oifname ${ifs} drop`),
      );

      const isolated = renderInterconnectPolicy({
        ...state,
        policy: [{ ...state.policy[0], forwards: false }],
      }) as string;

      expect(isolated).not.toContain(`iifname != "dic-*" oifname ${ifs}`);
    });

    it('restricts peering interfaces to their prefixes and isolates non-forwarding hosts', () => {
      const policy = renderInterconnectPolicy({
        ...state,
        policy: [{ ...state.policy[0], forwards: false, rules: [], defaultPolicy: 'allow' }],
        peeringPolicy: [
          {
            peeringId: 'p1',
            interface: 'dic-4e5f6a7b',
            allowedLocal: ['10.200.3.3/32', '10.30.0.0/24'],
            allowedRemote: ['10.201.0.1/32', '10.40.0.0/24'],
          },
        ],
      }) as string;

      expect(policy).toContain('iifname "dic-4e5f6a7b" ip daddr { 10.200.3.3/32, 10.30.0.0/24 } accept');
      expect(policy).toContain('oifname "dic-4e5f6a7b" ip daddr { 10.201.0.1/32, 10.40.0.0/24 } accept');
      expect(policy).toContain('oifname "dic-4e5f6a7b" drop');
      expect(policy).toMatch(/chain input[\s\S]*iifname \{ "dic-0a1b2c3d", "dic-4e5f6a7b" \} accept/);
      expect(policy).toMatch(/chain forward[\s\S]*iifname \{ "dic-0a1b2c3d", "dic-4e5f6a7b" \} drop/);
    });

    it('is null without links and rejects bad values', () => {
      expect(renderInterconnectPolicy({ ...state, links: [] })).toBeNull();
      expect(() =>
        renderInterconnectPolicy({ ...state, policy: [{ ...state.policy[0], interfaces: ['eth0"; flush'] }] }),
      ).toThrow();
      expect(() =>
        renderInterconnectPolicy({
          ...state,
          policy: [{ ...state.policy[0], rules: [{ ...state.policy[0].rules[0], sources: ['10.0.0.0/8 }'] }] }],
        }),
      ).toThrow();
    });
  });
});
