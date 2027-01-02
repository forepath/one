import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { hasBash } from '../../testing/interconnect-bash.testing';
import { PEER_PUBLIC_KEY } from '../../testing/interconnect-detect.testing';
import { state, frr, PEER_ID } from '../../testing/interconnect-host-states.testing';
import {
  buildInterconnectChangeFiles,
  buildInterconnectTeardownFiles,
} from '../../utils/host/interconnect-change-files.utils';

import {
  INTERCONNECT_APPLY_PROGRAM,
  INTERCONNECT_WG_APPARMOR_ENSURE,
  INTERCONNECT_WG_APPARMOR_RULE,
  INTERCONNECT_WG_APPARMOR_REMOVE,
} from './interconnect-apply-program.constants';
import { INTERCONNECT_PSK_DIR, INTERCONNECT_POLICY_FILE, INTERCONNECT_CONF_FILE } from './interconnect-host.constants';
import { INTERCONNECT_FRR_FOREIGN_MARKER } from './interconnect-scripts.constants';

// Host paths point into a temporary directory, so the apply program can run for real (system tools stubbed).
const mockRoot = join(tmpdir(), `decabill-ic-spec-${process.pid}`);

jest.mock('./interconnect-host.constants', () => {
  const actual = jest.requireActual('./interconnect-host.constants');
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

const PSK = 'HIgo9xNzJMWLKASShiTqIybxZ0U3wGLiUeJ1PKf8ykw=';

describe('interconnect-apply-program.constants', () => {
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
