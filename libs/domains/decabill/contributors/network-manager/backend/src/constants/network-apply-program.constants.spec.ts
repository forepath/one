import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'os';
import { join } from 'path';

import { NETWORK_APPLY_LINKS_COMMAND } from '@decabill/network-manager-api';

import type { NetworkBondSpec } from '../types/network-entries.types';
import { renderNetworkStateFile } from '../utils/network-state-file.utils';
import { applyProgramUpgradeCommand, buildNetworkUninstallScript } from '../utils/network-tooling-scripts.utils';

import { NETWORK_APPLY_PROGRAM } from './network-apply-program.constants';
import { NETWORK_MANAGER_LINKS_FILE, NETWORK_MANAGER_STATE_FILE } from './network-manager.constants';

// Host paths point into a temporary directory; `ip` is a small stateful fake (one file per interface holding its
// `ip -d -o link` line), so the apply program runs for real.
const mockRoot = join(tmpdir(), `decabill-nm-links-spec-${process.pid}`);

jest.mock('../constants/network-manager.constants', () => {
  const actual = jest.requireActual('../constants/network-manager.constants');
  const decabill = `${jest.requireActual('path').join(jest.requireActual('os').tmpdir(), `decabill-nm-links-spec-${process.pid}`)}/etc`;
  const host = `${decabill}/network`;

  return {
    ...actual,
    NETWORK_MANAGER_DECABILL_DIR: decabill,
    NETWORK_MANAGER_HOST_DIR: host,
    NETWORK_MANAGER_STATE_FILE: `${host}/network.conf`,
    NETWORK_MANAGER_LINKS_FILE: `${host}/links`,
    NETWORK_MANAGER_PENDING_DIR: `${host}/pending`,
  };
});

const FAKE_IP = `#!/bin/bash
S="$FAKE_STATE"
echo "ip $*" >> "$FAKE_LOG"
last="\${@: -1}"
case "$*" in
  "-d -o link show dev "*) [ -f "$S/$last" ] && cat "$S/$last" && exit 0; exit 1 ;;
  "link show dev "*) [ -f "$S/$last" ] || exit 1 ;;
  "-o link show master "*) for f in "$S"/*; do grep -q " master $last " "$f" && cat "$f"; done; exit 0 ;;
  "link add link "*)
    set -- $*; echo "20: $6@$4: <BROADCAST,MULTICAST> mtu 1500 state UP \\\\    vlan protocol 802.1Q id \${10} <REORDER_HDR> " > "$S/$6" ;;
  "link add "*)
    set -- $*; n=$3; shift 4; echo "21: $n: <BROADCAST,MULTICAST,MASTER> mtu 1500 state UP \\\\    bond $* " > "$S/$n" ;;
  "link set dev "*" master "*) set -- $*; sed -i "s/\\$/ master $6 /" "$S/$4" ;;
  "link set dev "*" nomaster") set -- $*; sed -i "s/ master [^ ]* //" "$S/$4" ;;
  "link set dev "*" type bond primary "*) set -- $*; sed -i "s/\\$/ primary $8 /" "$S/$4" ;;
  "link del dev "*)
    rm -f "$S/$last"
    for f in "$S"/*; do
      [ -e "$f" ] || continue
      if grep -q "@$last: " "$f"; then rm -f "$f"; else sed -i "s/ master $last //" "$f"; fi
    done ;;
esac
exit 0
`;
const BOND: NetworkBondSpec = {
  name: 'bond1',
  mode: 'active-backup',
  members: ['dummy0', 'dummy1'],
  miimon: 100,
  primary: 'dummy0',
  lacpRate: null,
  xmitHashPolicy: null,
  mtu: null,
};

describe('NETWORK_APPLY_PROGRAM', () => {
  const dir = mockRoot;
  const state = join(dir, 'state');
  const bin = join(dir, 'bin');
  const log = join(dir, 'log');

  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(`${dir}/etc/network`, { recursive: true });
    mkdirSync(state, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'ip'), FAKE_IP);
    chmodSync(join(bin, 'ip'), 0o755);

    for (const tool of ['sysctl', 'nft']) {
      writeFileSync(join(bin, tool), `#!/bin/bash\necho "${tool} $*" >> ${log}\n`);
      chmodSync(join(bin, tool), 0o755);
    }

    // System interfaces: a provider bond with two NICs, two free dummies, an Interconnect gretap only later.
    nic('eth0', 'master bond0');
    nic('eth1', 'master bond0');
    writeFileSync(join(state, 'bond0'), '4: bond0: <MASTER,UP> mtu 1500 state UP \\    bond mode 802.3ad miimon 100 ');
    nic('dummy0');
    nic('dummy1');
    writeFileSync(join(dir, 'apply'), NETWORK_APPLY_PROGRAM);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function nic(name: string, extra = ''): void {
    writeFileSync(
      join(state, name),
      `3: ${name}: <BROADCAST,UP> mtu 1500 state UP \\    dummy ${extra ? `${extra} ` : ''}\n`,
    );
  }

  function conf(bonds: NetworkBondSpec[], vlans: { name: string; parent: string; vlanId: number }[], extra = ''): void {
    writeFileSync(
      NETWORK_MANAGER_STATE_FILE,
      renderNetworkStateFile({
        bonds,
        vlans: vlans.map((vlan) => ({ ...vlan, mtu: null })),
        addresses: [
          { interface: 'bond1.10', address: '10.10.0.1/24', family: 'ipv4' },
          { interface: 'tenant5', address: '10.5.0.1/24', family: 'ipv4' },
          { interface: 'eth9', address: '192.0.2.1/32', family: 'ipv4' },
        ],
        routes: [{ destination: '10.50.0.0/16', gateway: null, interface: 'tenant5', metric: null, family: 'ipv4' }],
        forwarding: { ipv4: true, ipv6: false },
        masquerades: [],
      }) + extra,
    );
  }

  function run(args: string[] = []): { status: number | null; calls: string[]; stderr: string } {
    rmSync(log, { force: true });

    const result = spawnSync('bash', [join(dir, 'apply'), ...args], {
      encoding: 'utf-8',
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}`, FAKE_STATE: state, FAKE_LOG: log },
    });

    return {
      status: result.status,
      calls: existsSync(log) ? readFileSync(log, 'utf-8').trim().split('\n') : [],
      stderr: result.stderr,
    };
  }

  const links = () =>
    existsSync(NETWORK_MANAGER_LINKS_FILE)
      ? readFileSync(NETWORK_MANAGER_LINKS_FILE, 'utf-8').split('\n').filter(Boolean)
      : [];
  const vlans = [
    { name: 'bond1.10', parent: 'bond1', vlanId: 10 },
    { name: 'tenant5', parent: 'dic-0a1b2c3d', vlanId: 5 },
  ];

  it('creates bonds and VLANs before addresses, skipping VLANs whose parent is not there yet', () => {
    conf([BOND], vlans);

    const first = run();

    expect(first.status).toBe(0);
    expect(first.calls).toEqual(
      expect.arrayContaining([
        'ip link add bond1 type bond mode active-backup miimon 100',
        'ip link set dev dummy0 down',
        'ip link set dev dummy0 master bond1',
        'ip link set dev dummy1 master bond1',
        'ip link set dev bond1 up',
        'ip link set dev bond1 type bond primary dummy0',
        'ip link add link bond1 name bond1.10 type vlan id 10',
        'ip addr replace 10.10.0.1/24 dev bond1.10',
        'sysctl -qw net.ipv4.ip_forward=1',
      ]),
    );
    expect(first.calls.indexOf('ip link add link bond1 name bond1.10 type vlan id 10')).toBeLessThan(
      first.calls.indexOf('ip addr replace 10.10.0.1/24 dev bond1.10'),
    );
    // Waiting VLAN: no failure, neither its address nor its route.
    expect(first.stderr).toContain('tenant5 waits for its parent dic-0a1b2c3d');
    expect(first.calls.some((call) => call.includes('tenant5'))).toBe(false);
    expect(links()).toEqual(['bond1', 'bond1.10']);

    // Idempotent: nothing is created again.
    const second = run();

    expect(second.status).toBe(0);
    expect(second.calls.filter((call) => call.startsWith('ip link add') || call.startsWith('ip link del'))).toEqual([]);

    // The tunnel comes up: the links re-run creates the VLAN with its address and route (no forwarding, no NAT).
    nic('dic-0a1b2c3d');

    const again = run(['--links']);

    expect(again.status).toBe(0);
    expect(again.calls).toEqual(
      expect.arrayContaining([
        'ip link add link dic-0a1b2c3d name tenant5 type vlan id 5',
        'ip addr replace 10.5.0.1/24 dev tenant5',
        'ip route replace 10.50.0.0/16 dev tenant5',
      ]),
    );
    expect(
      again.calls.some((call) => call.includes('eth9') || call.startsWith('sysctl') || call.startsWith('nft')),
    ).toBe(false);
    expect(links()).toEqual(['bond1', 'bond1.10', 'tenant5']);
  });

  it('re-creates a bond whose mode changed and releases members that left', () => {
    conf([BOND], [vlans[0]]);
    run();
    conf([{ ...BOND, mode: '802.3ad', primary: null, members: ['dummy0'] }], [vlans[0]]);

    const result = run();

    expect(result.status).toBe(0);
    expect(result.calls).toEqual(
      expect.arrayContaining([
        'ip link del dev bond1',
        'ip link add bond1 type bond mode 802.3ad miimon 100 lacp_rate slow xmit_hash_policy layer2',
        'ip link set dev dummy0 master bond1',
        'ip link add link bond1 name bond1.10 type vlan id 10',
      ]),
    );
    expect(readFileSync(join(state, 'dummy1'), 'utf-8')).not.toContain('master');

    conf([{ ...BOND, primary: null, members: ['dummy0'] }], []);
    run();
    conf([{ ...BOND, primary: null, members: ['dummy0'] }], []);

    const release = run();

    expect(release.calls.filter((call) => call.startsWith('ip link add') || call.startsWith('ip link del'))).toEqual(
      [],
    );
  });

  it('removes Decabill bonds and VLANs no longer listed (rollback), never system interfaces', () => {
    conf([BOND], [vlans[0]]);
    run();
    conf([], []);

    const result = run();

    expect(result.status).toBe(0);
    expect(result.calls).toEqual(
      expect.arrayContaining(['ip link del dev bond1.10', 'ip link del dev bond1', 'ip link set dev dummy0 up']),
    );
    expect(result.calls.indexOf('ip link del dev bond1.10')).toBeLessThan(
      result.calls.indexOf('ip link del dev bond1'),
    );
    expect(result.calls.some((call) => call.includes('bond0'))).toBe(false);
    expect(existsSync(join(state, 'bond0'))).toBe(true);
    expect(links()).toEqual([]);
  });

  it('leaves interfaces alone that Decabill did not create (and fails the run)', () => {
    conf(
      [{ ...BOND, name: 'bond0', members: ['dummy0'], primary: null }],
      [{ name: 'eth0.5', parent: 'eth0', vlanId: 5 }],
    );
    writeFileSync(
      join(state, 'eth0.5'),
      '9: eth0.5@eth0: <UP> mtu 1500 \\    vlan protocol 802.1Q id 5 <REORDER_HDR> \n',
    );

    const result = run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bond0 was not created by Decabill, left alone');
    expect(result.stderr).toContain('eth0.5 was not created by Decabill, left alone');
    expect(result.calls.some((call) => /link (del|add|set dev) (bond0|eth0\.5)\b/.test(call))).toBe(false);
  });

  it('never enslaves a member of a bond Decabill did not create', () => {
    conf([{ ...BOND, members: ['eth1'], primary: null }], []);

    const result = run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('eth1 is a member of bond0, left alone');
    expect(result.calls).not.toContain('ip link set dev eth1 master bond1');
  });

  it('upgrades the apply program in place and keeps the uninstall while bonds or VLANs are configured', () => {
    expect(applyProgramUpgradeCommand()).toMatch(
      /base64 -d > \/usr\/local\/sbin\/decabill-network-apply\.tmp && chmod 700/,
    );
    expect(NETWORK_APPLY_LINKS_COMMAND).toBe(
      '[ -x /usr/local/sbin/decabill-network-apply ] && /usr/local/sbin/decabill-network-apply --links || true',
    );
    expect(buildNetworkUninstallScript()).toContain("grep -qE '^(bond|vlan|addr|route|forward|masq) '");
    expect(spawnSync('bash', ['-n'], { input: NETWORK_APPLY_PROGRAM }).status).toBe(0);
  });
});
