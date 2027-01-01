import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Host paths point into a temporary directory, so the apply program can run for real (system tools stubbed).
const mockRoot = join(tmpdir(), `decabill-ic-spec-${process.pid}`);

jest.mock('../constants/interconnect.constants', () => {
  const actual = jest.requireActual('../constants/interconnect.constants');
  const root = jest.requireActual('path').join(jest.requireActual('os').tmpdir(), `decabill-ic-spec-${process.pid}`);
  const host = `${root}/etc/decabill/interconnect`;

  return {
    ...actual,
    INTERCONNECT_DECABILL_DIR: `${root}/etc/decabill`,
    INTERCONNECT_HOST_DIR: host,
    INTERCONNECT_PRIVATE_KEY_FILE: `${host}/private.key`,
    INTERCONNECT_CONF_FILE: `${host}/interconnect.conf`,
    INTERCONNECT_POLICY_FILE: `${host}/policy.nft`,
    INTERCONNECT_PSK_DIR: `${host}/psk`,
    INTERCONNECT_SECRETS_DIR: `${host}/secrets`,
    INTERCONNECT_FRR_DIR: `${host}/frr`,
    INTERCONNECT_FRR_FILE: `${host}/frr/frr.conf`,
    INTERCONNECT_RUN_DIR: `${root}/run`,
    INTERCONNECT_SYSTEM_FRR_CONF: `${root}/etc/frr/frr.conf`,
  };
});

import {
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_FRR_FILE,
  INTERCONNECT_POLICY_FILE,
  INTERCONNECT_PSK_DIR,
} from '../constants/interconnect.constants';

import { HOST_PUBLIC_KEY, PEER_PUBLIC_KEY } from './__fixtures__/interconnect-detect.fixtures';
import type { HostDesiredState, HostFrrState, HostLinkState } from './interconnect-desired-state.utils';
import {
  INTERCONNECT_WG_APPARMOR_ENSURE,
  INTERCONNECT_WG_APPARMOR_REMOVE,
  INTERCONNECT_WG_APPARMOR_RULE,
  INTERCONNECT_APPLY_COMMAND,
  INTERCONNECT_APPLY_PROGRAM,
  INTERCONNECT_FRR_FOREIGN_MARKER,
  INTERCONNECT_SERVICE_UNIT,
  buildFrrInstallScript,
  buildInterconnectChangeFiles,
  buildInterconnectInstallScript,
  buildInterconnectTeardownFiles,
  buildInterconnectUninstallScript,
  buildWireguardProbeScript,
  interconnectBgpPasswordFile,
  interconnectPskFile,
  parseInterconnectPublicKey,
  renderFrrConfig,
  renderInterconnectConf,
  renderInterconnectPolicy,
} from './interconnect-scripts.utils';

const hasBash = !spawnSync('bash', ['-c', 'true']).error;
const PEER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const PSK = 'HIgo9xNzJMWLKASShiTqIybxZ0U3wGLiUeJ1PKf8ykw=';

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

const wgLink: HostLinkState = {
  linkId: 'l1',
  networkId: 'n1',
  peeringId: null,
  memberId: 'm1',
  peerMemberId: 'm2',
  interfaceName: 'dic-0a1b2c3d',
  transport: 'wireguard',
  underlay: 'private',
  mtu: 1390,
  listenPort: 51820,
  local: '10.0.0.2',
  remote: '10.0.0.3',
  remotePort: 51821,
  vni: null,
  greKey: null,
  pskEnabled: true,
  wireguard: {
    publicKey: PEER_PUBLIC_KEY,
    endpoint: '10.0.0.3:51821',
    allowedIps: ['10.200.3.2/32', '10.30.0.0/24'],
    keepalive: 25,
  },
};
const vxlanLink: HostLinkState = {
  ...wgLink,
  linkId: 'l2',
  interfaceName: 'dic-4e5f6a7b',
  transport: 'vxlan',
  mtu: 1400,
  listenPort: 51830,
  remote: '10.0.0.4',
  vni: 4242,
  pskEnabled: false,
  wireguard: null,
};
const greLink: HostLinkState = {
  ...vxlanLink,
  linkId: 'l3',
  interfaceName: 'dic-99887766',
  transport: 'gre',
  mtu: 1476,
  local: '2001:db8:1::1',
  remote: '2001:db8:2::1',
  greKey: 42,
  vni: null,
};
const state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes' | 'policy' | 'peeringPolicy' | 'frr'> = {
  links: [wgLink, vxlanLink],
  addresses: [
    { interface: 'dic-0a1b2c3d', cidr: '10.200.3.1/32' },
    { interface: 'dic-4e5f6a7b', cidr: '10.200.3.1/32' },
    { interface: 'dic-ffffffff', cidr: '10.200.3.1/32' },
  ],
  routes: [
    { destination: '10.200.3.2/32', interface: 'dic-0a1b2c3d', metric: 10 },
    { destination: '10.30.0.0/24', interface: 'dic-0a1b2c3d', metric: 100 },
  ],
  policy: [
    {
      networkId: 'n1',
      interfaces: ['dic-0a1b2c3d', 'dic-4e5f6a7b'],
      defaultPolicy: 'deny',
      forwards: true,
      rules: [
        {
          action: 'accept',
          protocol: 'tcp',
          portFrom: 443,
          portTo: 443,
          sources: ['10.200.3.2/32', 'fd12::2/128'],
          destinations: null,
          comment: 'web',
        },
        {
          action: 'accept',
          protocol: 'icmp',
          portFrom: null,
          portTo: null,
          sources: null,
          destinations: null,
          comment: '',
        },
        {
          action: 'drop',
          protocol: 'udp',
          portFrom: 1000,
          portTo: 2000,
          sources: ['10.200.3.4/32'],
          destinations: ['fd12::1/128'],
          comment: '',
        },
      ],
    },
  ],
  peeringPolicy: [],
  frr: null,
};
const frr: HostFrrState = {
  networkId: 'n1',
  routerId: '10.200.3.3',
  asn: 4200000000,
  ospfArea: '0.0.0.0',
  bfd: true,
  ospfInterfaces: [{ interface: 'dic-0a1b2c3d', cost: 10 }],
  announced: [{ cidr: '10.30.0.0/24', metric: 100 }],
  overlays: ['10.200.3.0/24'],
  bgpNeighbors: [
    { id: PEER_ID, address: '192.0.2.1', asn: 65001, bfd: true, passwordSet: true, description: 'office' },
  ],
  rejectPrefixes: ['0.0.0.0/0', '::/0', '10.0.0.0/16'],
};

describe('interconnect-scripts.utils', () => {
  it('lets the Network Manager re-create its VLANs on (re)created Layer-2 links', () => {
    expect(INTERCONNECT_APPLY_PROGRAM).toContain('/usr/local/sbin/decabill-network-apply --links || true');
    expect(INTERCONNECT_APPLY_PROGRAM.indexOf('decabill-network-apply --links')).toBeGreaterThan(
      INTERCONNECT_APPLY_PROGRAM.indexOf('# 3. Links'),
    );
  });

  it('reconfigures FRR before the static routes (zebra withdraws its routes first when dynamic mode ends)', () => {
    expect(INTERCONNECT_APPLY_PROGRAM.indexOf('# 5b. FRR')).toBeGreaterThan(-1);
    expect(INTERCONNECT_APPLY_PROGRAM.indexOf('# 5b. FRR')).toBeLessThan(
      INTERCONNECT_APPLY_PROGRAM.indexOf('# 6. Routes'),
    );
    expect(INTERCONNECT_APPLY_PROGRAM).toContain('timeout 60 systemctl stop frr');
    expect(INTERCONNECT_APPLY_PROGRAM).not.toContain('systemctl reload frr');
  });

  it('lets the confined wg (Ubuntu AppArmor) read the key directory through the local override, idempotently', () => {
    const root = join(tmpdir(), `ic-aa-${process.pid}`);
    const rewrite = (script: string) =>
      script.replaceAll('/etc/apparmor.d', `${root}/apparmor.d`).replaceAll('apparmor_parser -r', 'true');

    rmSync(root, { recursive: true, force: true });
    mkdirSync(join(root, 'apparmor.d'), { recursive: true });
    writeFileSync(join(root, 'apparmor.d', 'wg'), 'profile wg /usr/bin/wg {}\n');
    const bin = join(root, 'bin');

    mkdirSync(bin);
    writeFileSync(join(bin, 'apparmor_parser'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env['PATH']}` };

    for (let run = 0; run < 2; run += 1) {
      expect(spawnSync('bash', ['-c', rewrite(INTERCONNECT_WG_APPARMOR_ENSURE)], { env }).status).toBe(0);
    }

    const local = readFileSync(join(root, 'apparmor.d', 'local', 'wg'), 'utf-8');

    expect(local.split('\n').filter((line) => line === INTERCONNECT_WG_APPARMOR_RULE)).toHaveLength(1);
    expect(spawnSync('bash', ['-c', rewrite(INTERCONNECT_WG_APPARMOR_REMOVE)], { env }).status).toBe(0);
    expect(readFileSync(join(root, 'apparmor.d', 'local', 'wg'), 'utf-8')).not.toContain(INTERCONNECT_WG_APPARMOR_RULE);
    rmSync(root, { recursive: true, force: true });
  });

  it('builds syntactically valid scripts', () => {
    for (const script of [
      INTERCONNECT_APPLY_PROGRAM,
      buildInterconnectInstallScript(),
      buildFrrInstallScript(),
      buildInterconnectUninstallScript(),
      buildWireguardProbeScript(),
      buildWireguardProbeScript({ force: true }),
    ]) {
      expect(bashSyntaxError(script)).toBeNull();
    }
  });

  it('installs WireGuard tooling with a host-generated key and probes WireGuard', () => {
    const script = buildInterconnectInstallScript();

    expect(script).toContain('flock -w');
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('pkg_install wireguard-tools');
    expect(script).toContain('wg genkey');
    expect(script).toContain('umask 077');
    expect(script).toContain('INTERCONNECT_PUBLIC_KEY $(wg pubkey');
    expect(script).toContain('ip link add dev dic-probe0 type wireguard');
    expect(script).toContain('INTERCONNECT_WIREGUARD_UNAVAILABLE');
    expect(script).toContain('INTERCONNECT_TOOLING_READY');
    expect(script).toContain('systemctl enable decabill-interconnect.service');
    // The private key is never printed.
    expect(script).not.toMatch(/cat [^\n]*private\.key/);
    expect(INTERCONNECT_SERVICE_UNIT).toContain('After=network-online.target decabill-network.service');
  });

  it('installs FRR on demand and refuses foreign configurations', () => {
    const script = buildFrrInstallScript();

    expect(script).toContain('pkg_install frr');
    expect(script).toContain('ospfd bgpd bfdd');
    expect(script).toContain(INTERCONNECT_FRR_FOREIGN_MARKER);
  });

  it('uninstalls everything it owns', () => {
    const script = buildInterconnectUninstallScript();

    expect(script).toContain('nft delete table inet decabill_ic');
    expect(script).toContain('ip link del dev "$IF"');
    expect(script).toContain('INTERCONNECT_TOOLING_REMOVED');
    expect(script).toContain('frr) [ $FRR_OURS = 1 ]');
  });

  it('parses the public key marker', () => {
    expect(
      parseInterconnectPublicKey(`log\nINTERCONNECT_PUBLIC_KEY ${HOST_PUBLIC_KEY}\nINTERCONNECT_TOOLING_READY`),
    ).toBe(HOST_PUBLIC_KEY);
    expect(parseInterconnectPublicKey('INTERCONNECT_PUBLIC_KEY nope')).toBeNull();
    expect(parseInterconnectPublicKey(undefined)).toBeNull();
  });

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

  describe('renderInterconnectConf', () => {
    it('renders links, addresses and routes of known interfaces only', () => {
      expect(renderInterconnectConf({ ...state, links: [...state.links, greLink] }).split('\n')).toEqual([
        '# Managed by Decabill (Interconnect). Changes made here are overwritten.',
        'wg dic-0a1b2c3d 51820 1390',
        `psk dic-0a1b2c3d ${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key`,
        `peer dic-0a1b2c3d ${PEER_PUBLIC_KEY} 10.0.0.3:51821 10.200.3.2/32,10.30.0.0/24 25`,
        'vxlan dic-4e5f6a7b 4242 10.0.0.2 10.0.0.4 51830 1400',
        'gre dic-99887766 2001:db8:1::1 2001:db8:2::1 42 1476',
        'addr dic-0a1b2c3d 10.200.3.1/32',
        'addr dic-4e5f6a7b 10.200.3.1/32',
        'route 10.200.3.2/32 dic-0a1b2c3d 10',
        'route 10.30.0.0/24 dic-0a1b2c3d 100',
        '',
      ]);
    });

    it('marks Docker hosts with links for DOCKER-USER (never without links)', () => {
      expect(renderInterconnectConf({ ...state, dockerForward: true }).split('\n')).toContain('docker-forward');
      expect(renderInterconnectConf({ ...state, dockerForward: false })).not.toContain('docker-forward');
      expect(renderInterconnectConf({ links: [], addresses: [], routes: [], dockerForward: true })).not.toContain(
        'docker-forward',
      );
    });

    it('renders roaming peers, IPv6 endpoints and host name endpoints', () => {
      const roaming = {
        ...wgLink,
        pskEnabled: false,
        listenPort: null,
        wireguard: { ...wgLink.wireguard!, endpoint: null },
      };

      expect(renderInterconnectConf({ links: [roaming], addresses: [], routes: [] })).toContain(
        `wg dic-0a1b2c3d - 1390\npeer dic-0a1b2c3d ${PEER_PUBLIC_KEY} - 10.200.3.2/32,10.30.0.0/24 25`,
      );
      expect(
        renderInterconnectConf({
          links: [{ ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: '[2001:DB8::1]:51821' } }],
          addresses: [],
          routes: [],
        }),
      ).toContain(' [2001:db8::1]:51821 ');
      expect(
        renderInterconnectConf({
          links: [{ ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: 'VPN.example.com:51821' } }],
          addresses: [],
          routes: [],
        }),
      ).toContain(' vpn.example.com:51821 ');
    });

    it.each([
      ['interface name', { ...wgLink, interfaceName: 'dic-0a1b2c3d;id' }],
      ['interface prefix', { ...wgLink, interfaceName: 'eth0' }],
      ['public key', { ...wgLink, wireguard: { ...wgLink.wireguard!, publicKey: '$(reboot)' } }],
      ['endpoint', { ...wgLink, wireguard: { ...wgLink.wireguard!, endpoint: '10.0.0.3:51821 ;id' } }],
      ['allowed IP', { ...wgLink, wireguard: { ...wgLink.wireguard!, allowedIps: ['10.0.0.0/8,0.0.0.0/0 x'] } }],
      ['MTU', { ...wgLink, mtu: 100 }],
      ['port', { ...wgLink, listenPort: 70000 }],
      ['VNI', { ...vxlanLink, vni: 0 }],
      ['VXLAN endpoint', { ...vxlanLink, remote: '10.0.0.0/24' }],
      ['mixed families', { ...vxlanLink, remote: '2001:db8::1' }],
      ['GRE key', { ...greLink, greKey: -1 }],
      ['missing peer', { ...wgLink, wireguard: null }],
    ])('rejects an invalid %s', (_label, link) => {
      expect(() => renderInterconnectConf({ links: [link as HostLinkState], addresses: [], routes: [] })).toThrow();
    });

    it('rejects duplicate interfaces, bad routes and the default route', () => {
      expect(() => renderInterconnectConf({ links: [wgLink, wgLink], addresses: [], routes: [] })).toThrow();
      expect(() =>
        renderInterconnectConf({
          links: [wgLink],
          addresses: [],
          routes: [{ destination: '0.0.0.0/0', interface: 'dic-0a1b2c3d', metric: 10 }],
        }),
      ).toThrow();
      expect(() =>
        renderInterconnectConf({
          links: [wgLink],
          addresses: [],
          routes: [{ destination: '10.1.0.0/16', interface: 'dic-0a1b2c3d', metric: 0 }],
        }),
      ).toThrow();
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

  describe('renderFrrConfig', () => {
    it('renders OSPF, BGP with prefix lists and a password placeholder', () => {
      const config = renderFrrConfig(frr, { hostname: 'gw-1' });

      expect(config.split('\n')[0]).toBe('! managed by decabill interconnect');
      expect(config).toContain('hostname gw-1');
      expect(config).toContain('ip prefix-list DECABILL-IC-REJECT seq 5 deny 0.0.0.0/0\n');
      expect(config).toContain('ip prefix-list DECABILL-IC-REJECT seq 10 deny 10.0.0.0/16 le 32');
      expect(config).toContain('ipv6 prefix-list DECABILL-IC-REJECT-V6 seq 5 deny ::/0');
      expect(config).toContain('ip prefix-list DECABILL-IC-OUT seq 15 permit 10.200.3.0/24');
      expect(config).toContain('ip prefix-list DECABILL-IC-OUT seq 20 permit 10.30.0.0/24');
      expect(config).toContain(
        'route-map DECABILL-IC-ANNOUNCE permit 10\n match ip address prefix-list DECABILL-IC-ANNOUNCE-1\n set metric 100',
      );
      expect(config).toContain('ip protocol ospf route-map DECABILL-IC-IMPORT');
      expect(config).toContain(
        'interface dic-0a1b2c3d\n ip ospf area 0.0.0.0\n ip ospf network point-to-point\n ip ospf cost 10\n ip ospf bfd',
      );
      expect(config).toContain(
        'router ospf\n ospf router-id 10.200.3.3\n passive-interface default\n no passive-interface dic-0a1b2c3d',
      );
      expect(config).toContain('router bgp 4200000000');
      expect(config).toContain(' neighbor 192.0.2.1 remote-as 65001');
      expect(config).toContain(
        ' neighbor 192.0.2.1 password @@DECABILL_BGP_PASSWORD_bbbbbbbb000040008000000000000001@@',
      );
      expect(config).toContain(' neighbor 192.0.2.1 bfd');
      expect(config).toContain('  neighbor 192.0.2.1 prefix-list DECABILL-IC-REJECT in');
      expect(config).toContain('  neighbor 192.0.2.1 prefix-list DECABILL-IC-OUT out');
      expect(config).toContain('  aggregate-address 10.200.3.0/24 summary-only');
      expect(config.trimEnd().endsWith('end')).toBe(true);
    });

    it('omits BGP without neighbors and rejects bad values', () => {
      const config = renderFrrConfig({ ...frr, bgpNeighbors: [], announced: [] });

      expect(config).not.toContain('router bgp');
      expect(config).not.toContain('redistribute kernel');
      expect(renderFrrConfig(frr, { hostname: 'bad host' })).not.toContain('hostname');
      expect(() => renderFrrConfig({ ...frr, ospfArea: '0.0.0.0\nrouter bgp 1' })).toThrow();
      expect(() => renderFrrConfig({ ...frr, routerId: 'fd00::1' })).toThrow();
      expect(() => renderFrrConfig({ ...frr, ospfInterfaces: [{ interface: 'eth0', cost: 1 }] })).toThrow();
      expect(() =>
        renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], address: '192.0.2.1 password x' }] }),
      ).toThrow();
      expect(() => renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], id: '../../x' }] })).toThrow();
      expect(
        renderFrrConfig({ ...frr, bgpNeighbors: [{ ...frr.bgpNeighbors[0], description: 'x\nrouter' }] }),
      ).not.toContain('description');
    });
  });

  it('redistributes device addresses into OSPF but not to BGP neighbors', () => {
    const config = renderFrrConfig({ ...frr, announced: [{ cidr: '10.200.3.4/32', metric: 100 }] });

    expect(config).toContain('ip prefix-list DECABILL-IC-ANNOUNCE-1 seq 5 permit 10.200.3.4/32');
    expect(config).toContain('redistribute kernel route-map DECABILL-IC-ANNOUNCE');
    expect(config).not.toMatch(/DECABILL-IC-OUT seq \d+ permit 10\.200\.3\.4/);
  });

  describe('change files', () => {
    it('writes conf, policy, FRR template and transit secrets', () => {
      const files = buildInterconnectChangeFiles(
        { ...state, frr },
        {
          psks: { 'dic-0a1b2c3d': PSK, 'dic-4e5f6a7b': PSK },
          bgpPasswords: { [PEER_ID]: 's3cret' },
        },
      );

      expect(files.map((file) => file.path)).toEqual([
        INTERCONNECT_CONF_FILE,
        INTERCONNECT_POLICY_FILE,
        INTERCONNECT_FRR_FILE,
        interconnectPskFile('dic-0a1b2c3d'),
        interconnectBgpPasswordFile(PEER_ID),
      ]);
      expect(files.every((file) => file.mode === '600')).toBe(true);
      expect(files[3].content).toBe(`${PSK}\n`);
      expect(INTERCONNECT_APPLY_COMMAND).toBe('/usr/local/sbin/decabill-interconnect-apply');
    });

    it('rejects invalid secrets and removes everything on teardown', () => {
      expect(() => buildInterconnectChangeFiles(state, { psks: { 'dic-0a1b2c3d': 'nope' } })).toThrow();
      expect(() => buildInterconnectChangeFiles(state, { bgpPasswords: { [PEER_ID]: 'a b' } })).toThrow();
      expect(() => buildInterconnectChangeFiles(state, { bgpPasswords: { x: 'ok' } })).toThrow();
      expect(() => interconnectPskFile('../../etc/shadow')).toThrow();

      const teardown = buildInterconnectTeardownFiles();

      expect(teardown.map((file) => [file.path, file.content === null])).toEqual([
        [INTERCONNECT_CONF_FILE, false],
        [INTERCONNECT_POLICY_FILE, true],
        [INTERCONNECT_FRR_FILE, true],
      ]);
    });
  });

  (hasBash ? describe : describe.skip)('apply program (temporary directory, stubbed system tools)', () => {
    const net = `${mockRoot}/sys`;
    const calls = `${mockRoot}/calls`;
    const program = () =>
      INTERCONNECT_APPLY_PROGRAM.replace(/\/sys\/class\/net/g, net).replaceAll(
        '/etc/apparmor.d',
        `${mockRoot}/apparmor.d`,
      );
    const stubs = `
ip() {
  echo "ip $*" >> ${calls}
  if [ "$1" = link ] && [ "$2" = add ]; then mkdir -p "${net}/$4"; return 0; fi
  if [ "$1" = link ] && [ "$2" = del ]; then rmdir "${net}/$4" 2> /dev/null; return 0; fi
  if [ "$1" = -o ] && [ "$2" = addr ]; then [ "$5" = dic-0a1b2c3d ] && echo "7: dic-0a1b2c3d    inet 10.200.9.9/32 scope global dic-0a1b2c3d"; return 0; fi
  if [ "$1" = -o ] && [ "$2" = route ] && [ "$3" = get ]; then [ -f ${mockRoot}/nat ] && echo "$4 via 172.31.0.1 dev ens5 src 172.31.0.5 uid 0"; return 0; fi
  if [ "$1" = -4 ] && [ "$2" = route ] && [ "$3" = show ]; then
    echo "10.200.3.2 dev dic-0a1b2c3d metric 10"
    echo "10.99.0.0/24 dev dic-0a1b2c3d metric 100"
    echo "10.0.0.0/16 via 10.0.0.1 dev enp7s0"
    return 0
  fi
  return 0
}
wg() { echo "wg $*" >> ${calls}; if [ "$1" = show ]; then echo "OLDPEERKEY="; fi; return 0; }
iptables() {
  echo "iptables $*" >> ${calls}
  [ -f ${mockRoot}/docker-user ] || return 1
  [ "$1" = -w ] && shift
  [ "$1" = -n ] && shift
  case "$1" in
    -L) return 0 ;;
    -C) grep -qxF -e "$3 $4" ${mockRoot}/docker-user; return $? ;;
    -I) echo "$3 $4" >> ${mockRoot}/docker-user; return 0 ;;
    -D) grep -qxF -e "$3 $4" ${mockRoot}/docker-user || return 1; grep -vxF -e "$3 $4" ${mockRoot}/docker-user > ${mockRoot}/du.tmp; mv ${mockRoot}/du.tmp ${mockRoot}/docker-user; return 0 ;;
  esac
  return 0
}
ip6tables() { return 1; }
nft() { echo "nft $*" >> ${calls}; return 0; }
systemctl() { echo "systemctl $*" >> ${calls}; return 0; }
timeout() { shift; "$@"; }
vtysh() { return 0; }
chown() { return 0; }
export -f ip wg iptables ip6tables nft systemctl timeout vtysh chown
`;

    function run(): { stdout: string; stderr: string; status: number | null; calls: string[] } {
      const result = spawnSync('bash', ['-c', `${stubs}\nbash -c "$1"`, '_', program()], { encoding: 'utf-8' });

      return {
        stdout: result.stdout,
        stderr: result.stderr,
        status: result.status,
        calls: existsSync(calls) ? readFileSync(calls, 'utf-8').trim().split('\n') : [],
      };
    }

    beforeEach(() => {
      rmSync(mockRoot, { recursive: true, force: true });
      mkdirSync(`${net}`, { recursive: true });
      mkdirSync(`${mockRoot}/etc/decabill/interconnect/psk`, { recursive: true });
      mkdirSync(`${mockRoot}/etc/decabill/interconnect/secrets`, { recursive: true });
      mkdirSync(`${mockRoot}/etc/decabill/interconnect/frr`, { recursive: true });
      mkdirSync(`${mockRoot}/etc/frr`, { recursive: true });
    });

    afterAll(() => {
      rmSync(mockRoot, { recursive: true, force: true });
    });

    function writeChange(files: ReturnType<typeof buildInterconnectChangeFiles>) {
      for (const file of files) {
        if (file.content === null) rmSync(file.path, { force: true });
        else writeFileSync(file.path, file.content);
      }
    }

    it('creates links, peers, addresses and routes and removes stale state', () => {
      mkdirSync(`${net}/dic-deadbeef`);
      mkdirSync(`${net}/eth0`);
      writeFileSync(`${INTERCONNECT_PSK_DIR}/dic-deadbeef.key`, 'old\n');
      writeChange(buildInterconnectChangeFiles(state, { psks: { 'dic-0a1b2c3d': PSK } }));

      const result = run();

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.calls[0]).toBe(`nft -f ${INTERCONNECT_POLICY_FILE}`);
      expect(result.calls).toContain('ip link del dev dic-deadbeef');
      expect(result.calls).not.toContain('ip link del dev eth0');
      expect(result.calls).toContain('ip link add dev dic-0a1b2c3d type wireguard');
      expect(result.calls).toContain(
        'ip link add dev dic-4e5f6a7b type vxlan id 4242 local 10.0.0.2 remote 10.0.0.4 dstport 51830',
      );
      expect(result.calls).toContain(
        `wg set dic-0a1b2c3d listen-port 51820 private-key ${mockRoot}/etc/decabill/interconnect/private.key`,
      );
      expect(result.calls).toContain('wg set dic-0a1b2c3d peer OLDPEERKEY= remove');
      expect(result.calls).toContain(
        `wg set dic-0a1b2c3d peer ${PEER_PUBLIC_KEY} endpoint 10.0.0.3:51821 allowed-ips 10.200.3.2/32,10.30.0.0/24 preshared-key ${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key persistent-keepalive 25`,
      );
      expect(result.calls).toContain('ip link set dev dic-0a1b2c3d mtu 1390 up');
      expect(result.calls).toContain('ip addr replace 10.200.3.1/32 dev dic-0a1b2c3d');
      expect(result.calls).toContain('ip addr del 10.200.9.9/32 dev dic-0a1b2c3d');
      expect(result.calls).toContain('ip route replace 10.200.3.2/32 dev dic-0a1b2c3d metric 10');
      expect(result.calls).toContain('ip -4 route del 10.99.0.0/24 dev dic-0a1b2c3d metric 100');
      expect(result.calls).not.toContain('ip -4 route del 10.200.3.2/32 dev dic-0a1b2c3d metric 10');
      expect(result.calls.some((call) => call.includes('enp7s0') && call.includes('del'))).toBe(false);
      expect(existsSync(`${INTERCONNECT_PSK_DIR}/dic-deadbeef.key`)).toBe(false);
      expect(existsSync(`${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key`)).toBe(true);
    });

    it('starts tunnels from the private address when the public one is translated by the provider', () => {
      writeFileSync(`${mockRoot}/nat`, '');
      writeChange(buildInterconnectChangeFiles(state));

      expect(run().calls).toContain(
        'ip link add dev dic-4e5f6a7b type vxlan id 4242 local 172.31.0.5 remote 10.0.0.4 dstport 51830',
      );
    });

    it('is idempotent: unchanged links are not recreated', () => {
      writeChange(buildInterconnectChangeFiles(state));
      run();
      rmSync(calls, { force: true });

      const second = run();

      expect(second.status).toBe(0);
      expect(second.calls.some((call) => call.startsWith('ip link add'))).toBe(false);
      expect(second.calls.some((call) => call.startsWith('ip link del'))).toBe(false);
    });

    it('accepts mesh traffic in DOCKER-USER on Docker hosts (idempotent) and removes it without links', () => {
      writeFileSync(`${mockRoot}/docker-user`, '');
      writeChange(buildInterconnectChangeFiles({ ...state, dockerForward: true }));

      expect(run().status).toBe(0);
      expect(run().status).toBe(0);
      expect(readFileSync(`${mockRoot}/docker-user`, 'utf-8').trim().split('\n')).toEqual(['-i dic-+', '-o dic-+']);

      writeChange(buildInterconnectTeardownFiles());

      expect(run().status).toBe(0);
      expect(readFileSync(`${mockRoot}/docker-user`, 'utf-8').trim()).toBe('');
    });

    it('leaves iptables alone without a DOCKER-USER chain', () => {
      writeChange(buildInterconnectChangeFiles({ ...state, dockerForward: true }));

      const result = run();

      expect(result.status).toBe(0);
      expect(result.calls.some((call) => call.startsWith('iptables -w -I'))).toBe(false);
    });

    it('removes everything on teardown and ignores invalid lines', () => {
      mkdirSync(`${net}/dic-0a1b2c3d`);
      writeChange(buildInterconnectTeardownFiles());
      writeFileSync(INTERCONNECT_CONF_FILE, 'wg dic-;reboot 1 1\nroute 10.0.0.0/8 eth0 1\n', { flag: 'a' });

      const result = run();

      expect(result.status).toBe(0);
      expect(result.calls).toContain('nft delete table inet decabill_ic');
      expect(result.calls).toContain('ip link del dev dic-0a1b2c3d');
      expect(result.calls.some((call) => call.includes('reboot') || call.includes('eth0'))).toBe(false);
    });

    it('renders FRR with passwords from the secret files and refuses foreign configurations', () => {
      writeChange(buildInterconnectChangeFiles({ ...state, frr }, { bgpPasswords: { [PEER_ID]: 's3cret' } }));

      const ours = run();
      const written = readFileSync(`${mockRoot}/etc/frr/frr.conf`, 'utf-8');

      expect(ours.status).toBe(0);
      expect(written).toContain(' neighbor 192.0.2.1 password s3cret');
      expect(written).not.toContain('@@DECABILL_BGP_PASSWORD_');
      expect(ours.calls).toContain('systemctl start frr');

      writeFileSync(`${mockRoot}/etc/frr/frr.conf`, 'frr version 8\nrouter bgp 65000\n');

      const foreign = run();

      expect(foreign.status).toBe(1);
      expect(foreign.stdout).toContain(INTERCONNECT_FRR_FOREIGN_MARKER);
      expect(readFileSync(`${mockRoot}/etc/frr/frr.conf`, 'utf-8')).toBe('frr version 8\nrouter bgp 65000\n');
    });

    it('drops the password line when the secret file is missing and resets FRR after dynamic mode', () => {
      writeChange(buildInterconnectChangeFiles({ ...state, frr }));
      run();
      expect(readFileSync(`${mockRoot}/etc/frr/frr.conf`, 'utf-8')).not.toContain('password');

      writeChange(buildInterconnectChangeFiles(state));
      run();
      expect(readFileSync(`${mockRoot}/etc/frr/frr.conf`, 'utf-8')).toBe(
        '! managed by decabill interconnect\nfrr defaults traditional\n',
      );
    });
  });
});
