import { spawnSync } from 'child_process';
import { rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { INTERCONNECT_APPLY_PROGRAM_SHA256 } from '../constants/host/interconnect-apply-program.constants';
import { INTERCONNECT_DETECT_SCRIPT } from '../constants/host/interconnect-detect.constants';
import {
  EL10_WIREGUARD_UNAVAILABLE_DETECT,
  HETZNER_GATEWAY_DETECT,
  HOST_PUBLIC_KEY,
  IP_LINK_GRE,
  NO_TOOLING_DETECT,
  PEER_PUBLIC_KEY,
  PRIVATE_KEY_LIKE,
  VXLAN_LINK,
  WG_DUMP_RAW,
  WIREGUARD_LINK,
} from '../testing/interconnect-detect.testing';

import {
  linkHealth,
  parseFrrState,
  parseInterconnectDetect,
  parseInterconnectLinks,
  parseInterconnectNft,
  parseWireguardDump,
  splitInterconnectDetectSections,
} from './interconnect-detect.utils';

const hasBash = !spawnSync('bash', ['-c', 'true']).error;

describe('interconnect-detect.utils', () => {
  it('treats an outdated apply program as missing tooling (reinstalled automatically), current or unhashed as installed', () => {
    const withHash = (hash: string) =>
      HETZNER_GATEWAY_DETECT.replace('@@tooling\ninstalled\n', `@@tooling\ninstalled\nsha256 ${hash}\n`);

    expect(parseInterconnectDetect(withHash(INTERCONNECT_APPLY_PROGRAM_SHA256))).toMatchObject({
      toolingInstalled: true,
      toolingOutdated: false,
    });
    expect(parseInterconnectDetect(withHash('0'.repeat(64)))).toMatchObject({
      toolingInstalled: false,
      toolingOutdated: true,
    });
    expect(parseInterconnectDetect(HETZNER_GATEWAY_DETECT)).toMatchObject({
      toolingInstalled: true,
      toolingOutdated: false,
    });
  });

  it('is a syntactically valid read-only script', () => {
    if (hasBash) {
      const result = spawnSync('bash', ['-n'], { input: INTERCONNECT_DETECT_SCRIPT, encoding: 'utf-8' });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    }

    expect(INTERCONNECT_DETECT_SCRIPT).not.toMatch(/ip link (add|del|set)(?! dev dic-probe0)/);
    expect(INTERCONNECT_DETECT_SCRIPT).not.toMatch(/nft (-f|add|delete|flush)/);
    expect(INTERCONNECT_DETECT_SCRIPT).not.toContain('wg set');
    expect(INTERCONNECT_DETECT_SCRIPT).not.toContain('cat /etc/decabill/interconnect/private.key');
  });

  (hasBash ? it : it.skip)('blanks private and pre-shared keys on the host', () => {
    const line = INTERCONNECT_DETECT_SCRIPT.split('\n').find((entry) => entry.startsWith('echo @@wgdump'));
    const dumpFile = join(tmpdir(), `decabill-ic-detect-${process.pid}.dump`);

    writeFileSync(dumpFile, `${WG_DUMP_RAW}\n`);

    const stub = `wg() { cat ${dumpFile}; }`;
    const result = spawnSync('bash', ['-c', `${stub}\n${line}`], { encoding: 'utf-8' });

    rmSync(dumpFile, { force: true });

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain(PRIVATE_KEY_LIKE);
    expect(result.stdout).toContain(HOST_PUBLIC_KEY);
    expect(result.stdout).toContain(PEER_PUBLIC_KEY);
    // Interfaces that are not Decabill's are not reported at all.
    expect(result.stdout).not.toContain('wg0');
    expect(parseWireguardDump(result.stdout.replace('@@wgdump\n', ''))[0].peers[0].allowedIps).toEqual([
      '10.200.0.2/32',
    ]);
  });

  it('filters the dump without an interval expression, which mawk of Debian 12 does not know', () => {
    const line = INTERCONNECT_DETECT_SCRIPT.split('\n').find((entry) => entry.startsWith('echo @@wgdump'));

    expect(line).toContain('length($1) == 12');
    expect(line).not.toMatch(/\{\d+\}/);
  });

  it('splits sections and ignores unknown ones', () => {
    const sections = splitInterconnectDetectSections('@@tooling\ninstalled\n@@bogus\nx\n@@wg\nyes\n@@end');

    expect(sections).toEqual({ tooling: 'installed', wg: 'yes' });
  });

  it('parses a Hetzner gateway', () => {
    const result = parseInterconnectDetect(HETZNER_GATEWAY_DETECT);

    expect(result).toMatchObject({
      toolingInstalled: true,
      configured: true,
      wireguardTools: true,
      wireguardAvailable: true,
      publicKey: HOST_PUBLIC_KEY,
      policy: { loaded: true, ruleCount: 3 },
    });
    expect(result.wireguard).toEqual([
      {
        interface: WIREGUARD_LINK,
        publicKey: HOST_PUBLIC_KEY,
        listenPort: 51820,
        peers: [
          {
            publicKey: PEER_PUBLIC_KEY,
            endpoint: '10.0.0.3:51821',
            allowedIps: ['10.200.0.2/32', '10.30.0.0/24'],
            latestHandshake: 1766400000,
            rxBytes: 123456,
            txBytes: 654321,
            keepalive: 25,
          },
        ],
      },
    ]);
    expect(result.links.map((link) => [link.name, link.kind, link.mtu, link.up])).toEqual([
      [WIREGUARD_LINK, 'wireguard', 1390, true],
      [VXLAN_LINK, 'vxlan', 1400, true],
    ]);
    expect(result.links[1]).toMatchObject({ local: '10.0.0.2', remote: '10.0.0.4', vni: 4242, port: 51830 });
    expect(result.frr).toEqual({
      installed: true,
      active: true,
      managed: true,
      foreign: false,
      ospfNeighbors: [{ neighborId: '10.200.0.2', state: 'Full/-', interface: WIREGUARD_LINK }],
      bgpPeers: [{ address: '192.0.2.1', state: 'Established', prefixesReceived: 3 }],
      bfdPeers: [{ peer: '192.0.2.1', status: 'up' }],
    });
  });

  it('reports WireGuard as unavailable on EL10 (RHEL-84185)', () => {
    const result = parseInterconnectDetect(EL10_WIREGUARD_UNAVAILABLE_DETECT);

    expect(result).toMatchObject({
      toolingInstalled: true,
      wireguardTools: true,
      wireguardAvailable: false,
      publicKey: HOST_PUBLIC_KEY,
      wireguard: [],
      links: [],
      policy: { loaded: false, ruleCount: 0 },
    });
    expect(result.frr.installed).toBe(false);
  });

  it('parses a host without tooling', () => {
    expect(parseInterconnectDetect(NO_TOOLING_DETECT)).toMatchObject({
      toolingInstalled: false,
      wireguardTools: false,
      wireguardAvailable: false,
      publicKey: null,
    });
    expect(parseInterconnectDetect('')).toMatchObject({ toolingInstalled: false, links: [] });
  });

  it('parses GRE keys, ignores foreign interfaces and broken JSON', () => {
    expect(parseInterconnectLinks(`${IP_LINK_GRE}\n{broken\n[{"ifname":"eth0"}]`)).toEqual([
      expect.objectContaining({ name: 'dic-99887766', kind: 'gre', key: 42, up: false, state: 'DOWN' }),
    ]);
    expect(parseInterconnectNft('not json')).toEqual({ loaded: false, ruleCount: 0 });
    expect(parseInterconnectNft('{"nftables":[{"table":{"family":"ip","name":"decabill_ic"}}]}').loaded).toBe(false);
    expect(parseFrrState({ frr: 'installed\nforeign', ospf: 'x', bgp: '{}', bfd: '{}' })).toMatchObject({
      foreign: true,
      ospfNeighbors: [],
      bgpPeers: [],
      bfdPeers: [],
    });
  });

  it('drops anything that is not a valid key from the dump', () => {
    const dump = [
      [WIREGUARD_LINK, '-', 'not-a-key', '51820', 'off'].join('\t'),
      [WIREGUARD_LINK, 'garbage', '-', '(none)', '(none)', '0', '0', '0', 'off'].join('\t'),
      [WIREGUARD_LINK, PEER_PUBLIC_KEY, '-', '(none)', '(none)', '0', '0', '0', 'off'].join('\t'),
    ].join('\n');

    expect(parseWireguardDump(dump)).toEqual([
      {
        interface: WIREGUARD_LINK,
        publicKey: null,
        listenPort: 51820,
        peers: [
          {
            publicKey: PEER_PUBLIC_KEY,
            endpoint: null,
            allowedIps: [],
            latestHandshake: null,
            rxBytes: 0,
            txBytes: 0,
            keepalive: null,
          },
        ],
      },
    ]);
  });

  it('derives link health', () => {
    const detect = parseInterconnectDetect(HETZNER_GATEWAY_DETECT);
    const now = 1766400000 + 60;

    expect(linkHealth(WIREGUARD_LINK, detect, { nowSeconds: now, staleSeconds: 180, transport: 'wireguard' })).toEqual({
      status: 'up',
      lastHandshakeAt: new Date(1766400000 * 1000),
      rxBytes: 123456,
      txBytes: 654321,
    });
    expect(
      linkHealth(WIREGUARD_LINK, detect, { nowSeconds: now + 600, staleSeconds: 180, transport: 'wireguard' }).status,
    ).toBe('down');
    expect(linkHealth(VXLAN_LINK, detect, { nowSeconds: now, staleSeconds: 180, transport: 'vxlan' })).toMatchObject({
      status: 'up',
      rxBytes: 1000,
    });
    expect(linkHealth('dic-ffffffff', detect, { nowSeconds: now, staleSeconds: 180, transport: 'gre' }).status).toBe(
      'unknown',
    );
  });
});
