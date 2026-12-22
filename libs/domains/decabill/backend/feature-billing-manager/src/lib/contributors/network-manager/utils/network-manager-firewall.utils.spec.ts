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
  describeFirewalldRule,
  firewalldRuleKind,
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

  describe('interfaces, forward chain, gre / esp, destinations', () => {
    it('gives match-all firewalld rich rules an explicit destination per family (an element-less rule is INVALID_RULE)', () => {
      const all = {
        action: 'allow',
        protocol: 'any',
        portFrom: null,
        portTo: null,
        source: null,
        family: 'both',
        comment: '',
      };

      expect(buildFirewalldRichRules(all as never)).toEqual([
        'rule family="ipv4" destination address="0.0.0.0/0" accept',
        'rule family="ipv6" destination address="::/0" accept',
      ]);
      expect(buildFirewalldRichRules({ ...all, family: 'ipv4' } as never)).toEqual([
        'rule family="ipv4" destination address="0.0.0.0/0" accept',
      ]);
      expect(buildFirewalldRichRules({ ...all, source: '10.0.0.0/8' } as never)).toEqual([
        'rule source address="10.0.0.0/8" accept',
      ]);
    });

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

    it('translates to firewalld (Decabill zone for interfaces, policies for forward rules, protocol gre / esp)', () => {
      const linkExact = { ...linkAccept, inInterface: 'dic-0a1b2c3d' };
      const forwardExact = { ...forward, inInterface: 'dic-0a1b2c3d', outInterface: 'enp7s0' };

      expect(firewalldRuleKind(linkExact)).toBe('zone-interface');
      expect(firewalldRuleKind(forwardExact)).toBe('forward-out');
      expect(firewalldRuleKind({ ...forwardExact, inInterface: null })).toBe('forward-in');
      expect(firewalldRuleKind(wgPort)).toBe('rich');

      expect(buildFirewalldAddCommand(linkExact)).toBe(
        [
          'firewall-cmd --permanent --info-zone=decabill-ic > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-zone=decabill-ic && firewall-cmd -q --permanent --zone=decabill-ic --set-target=ACCEPT; }',
          'firewall-cmd -q --permanent --zone=decabill-ic --add-interface=dic-0a1b2c3d',
          'firewall-cmd -q --reload',
        ].join('\n'),
      );
      expect(buildFirewalldDeleteCommand(linkExact)).toBe(
        [
          'firewall-cmd -q --permanent --zone=decabill-ic --remove-interface=dic-0a1b2c3d || true',
          'firewall-cmd -q --reload',
        ].join('\n'),
      );
      expect(buildFirewalldAddCommand(forwardExact)).toBe(
        [
          'firewall-cmd --permanent --info-zone=decabill-ic > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-zone=decabill-ic && firewall-cmd -q --permanent --zone=decabill-ic --set-target=ACCEPT; }',
          'firewall-cmd --permanent --info-policy=decabill-ic-fwd > /dev/null 2>&1 || { firewall-cmd -q --permanent --new-policy=decabill-ic-fwd && firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-ingress-zone=decabill-ic && firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-egress-zone=ANY && firewall-cmd -q --permanent --policy=decabill-ic-fwd --set-target=CONTINUE; }',
          'firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-rich-rule=\'rule family="ipv4" destination address="0.0.0.0/0" accept\'',
          'firewall-cmd -q --permanent --policy=decabill-ic-fwd --add-rich-rule=\'rule family="ipv6" destination address="::/0" accept\'',
          'firewall-cmd -q --reload',
        ].join('\n'),
      );
      expect(buildFirewalldAddCommand({ ...forwardExact, inInterface: null })).toContain(
        '--policy=decabill-ic-rev --add-ingress-zone=ANY',
      );
      expect(buildFirewalldOfflineAddCommand(linkExact)).toContain(
        'firewall-offline-cmd -q --zone=decabill-ic --add-interface=dic-0a1b2c3d',
      );
      expect(buildFirewalldOfflineDeleteCommand(forwardExact)).toBe(
        [
          'firewall-offline-cmd -q --policy=decabill-ic-fwd --remove-rich-rule=\'rule family="ipv4" destination address="0.0.0.0/0" accept\' || true',
          'firewall-offline-cmd -q --policy=decabill-ic-fwd --remove-rich-rule=\'rule family="ipv6" destination address="::/0" accept\' || true',
        ].join('\n'),
      );
      expect(buildFirewalldRichRules(gre)).toEqual([
        'rule family="ipv4" source address="198.51.100.7/32" protocol value="gre" accept',
      ]);
      expect(buildFirewalldRichRules(esp)).toEqual(['rule protocol value="esp" accept']);
      expect(buildFirewalldRichRules(toDestination)).toEqual([
        'rule family="ipv4" destination address="10.0.0.2/32" port port="443" protocol="tcp" accept',
      ]);
      expect(describeFirewalldRule(linkExact)).toEqual(['zone decabill-ic interface dic-0a1b2c3d']);
      expect(bashSyntaxError(buildFirewalldAddCommand(forwardExact))).toBeNull();
      expect(bashSyntaxError(buildFirewalldOfflineAddCommand(forwardExact))).toBeNull();
    });

    it('refuses what firewalld cannot express', () => {
      expect(backendSupportsRule('firewalld', linkAccept)).toBe('firewalld cannot match interface wildcards');
      expect(backendSupportsRule('firewalld', { ...wgPort, inInterface: 'enp7s0' })).toContain('accept all traffic');
      expect(backendSupportsRule('firewalld', { ...forward, action: 'deny' })).toContain('forward rules');
      expect(backendSupportsRule('firewalld', { ...forward, inInterface: null, outInterface: null })).toContain(
        'forward rules',
      );
      expect(backendSupportsRule('firewalld', { ...linkAccept, inInterface: 'dic-0a1b2c3d' })).toBeNull();
      expect(backendSupportsRule('nftables', linkAccept)).toBeNull();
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
});
