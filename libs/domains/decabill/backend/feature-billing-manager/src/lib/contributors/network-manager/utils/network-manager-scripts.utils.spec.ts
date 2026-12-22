import { spawnSync } from 'child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { NETWORK_MANAGER_PENDING_DIR, NETWORK_MANAGER_STATE_FILE } from '../constants/network-manager.constants';

// Host paths point into a temporary directory, so the generated scripts can run for real (system tools stubbed).
// (jest.mock is hoisted above every import: the factory derives the same per-process root on its own.)
const mockRoot = join(tmpdir(), `decabill-nm-spec-${process.pid}`);

jest.mock('../constants/network-manager.constants', () => {
  const actual = jest.requireActual('../constants/network-manager.constants');
  const decabill = `${jest.requireActual('path').join(jest.requireActual('os').tmpdir(), `decabill-nm-spec-${process.pid}`)}/etc`;
  const host = `${decabill}/network`;

  return {
    ...actual,
    NETWORK_MANAGER_DECABILL_DIR: decabill,
    NETWORK_MANAGER_HOST_DIR: host,
    NETWORK_MANAGER_FIREWALL_FILE: `${host}/firewall.nft`,
    NETWORK_MANAGER_STATE_FILE: `${host}/network.conf`,
    NETWORK_MANAGER_PENDING_DIR: `${host}/pending`,
    NETWORK_MANAGER_CHANGE_LOCK: `${host}/change.lock`,
  };
});

import {
  NETWORK_APPLY_PROGRAM,
  NETWORK_CHANGE_BUSY_MARKER,
  NETWORK_RECOVER_NOW_SCRIPT,
  NETWORK_RECOVER_PROGRAM,
  NETWORK_RECOVER_UNIT,
  parseRecoveredChangeIds,
  NETWORK_CHANGE_APPLIED_MARKER,
  NETWORK_CHANGE_CONFIRMED_MARKER,
  NETWORK_CHANGE_FAILED_MARKER,
  NETWORK_CHANGE_ROLLED_BACK_MARKER,
  addressDeleteCommand,
  buildFirewallDisableCommands,
  buildFirewallEnableCommands,
  buildNetworkChangeScript,
  buildNetworkConfirmScript,
  buildNetworkDirectChangeScript,
  buildNetworkInstallScript,
  buildNetworkMarkerCleanupScript,
  buildNetworkUninstallScript,
  isMarkerPresent,
  networkRollbackUnit,
  renderNetworkStateFile,
  routeDeleteCommand,
} from './network-manager-scripts.utils';

const CHANGE_ID = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';
const hasBash = !spawnSync('bash', ['-c', 'true']).error;

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

describe('network-manager-scripts.utils', () => {
  it('builds syntactically valid scripts', () => {
    for (const script of [
      buildNetworkInstallScript(),
      buildNetworkUninstallScript(),
      NETWORK_APPLY_PROGRAM,
      buildNetworkConfirmScript(CHANGE_ID),
      buildNetworkDirectChangeScript({ files: [], apply: 'ufw allow 22/tcp' }),
      NETWORK_RECOVER_PROGRAM,
      NETWORK_RECOVER_NOW_SCRIPT,
      buildNetworkMarkerCleanupScript([CHANGE_ID]),
      buildNetworkChangeScript({
        changeId: CHANGE_ID,
        rollbackSeconds: 120,
        files: [],
        apply: 'true',
        rollback: 'true',
      }),
      ...(['ufw', 'firewalld', 'nftables'] as const).flatMap((backend) => {
        const enable = buildFirewallEnableCommands({ backend, ruleCommands: ['true'] });
        const disable = buildFirewallDisableCommands(backend);

        return [enable.apply, enable.rollback, disable.apply, disable.rollback];
      }),
    ]) {
      expect(bashSyntaxError(script)).toBeNull();
    }
  });

  it('installs without enabling a firewall and holds the package lock', () => {
    const script = buildNetworkInstallScript();

    expect(script).toContain('flock -w');
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('systemctl disable --now firewalld');
    expect(script).toContain('decabill-network-recover.service');
    expect(script).toContain('>> /var/log/decabill-network-install.log');
    expect(script).not.toContain('/tmp/decabill-network-install.log');
    expect(NETWORK_RECOVER_UNIT).toMatch(/After=.*decabill-firewall\.service decabill-network\.service/);
    expect(script).not.toMatch(
      /ufw (--force )?enable|systemctl enable --now firewalld|systemctl enable decabill-firewall/,
    );
  });

  it('uninstalls without disabling a firewall or flushing rules', () => {
    const script = buildNetworkUninstallScript();

    expect(script).not.toMatch(
      /ufw (--force )?disable|systemctl (disable|stop) .*firewalld|nft (flush|delete)|ip (addr|route) (del|flush)/,
    );
    expect(script).toContain("grep -qE '^(bond|vlan|addr|route|forward|masq) '");
    expect(script).not.toContain('/tmp/decabill-network-install.log');
    expect(parseRecoveredChangeIds(`x\nNETWORK_RECOVERED ${CHANGE_ID}\nNETWORK_RECOVERED bad\n`)).toEqual([CHANGE_ID]);
  });

  it('validates change ids', () => {
    expect(networkRollbackUnit(CHANGE_ID)).toBe(`decabill-network-rollback-${CHANGE_ID}`);
    expect(() => networkRollbackUnit('x; reboot')).toThrow();
    expect(() => buildNetworkMarkerCleanupScript(['../../etc'])).toThrow();
  });

  it('renders the state file', () => {
    expect(
      renderNetworkStateFile({
        addresses: [{ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' }],
        routes: [{ destination: '10.20.0.0/16', gateway: '10.0.0.1', interface: null, metric: null, family: 'ipv4' }],
        forwarding: { ipv4: true, ipv6: false },
        masquerades: [{ interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' }],
      }).split('\n'),
    ).toEqual([
      expect.stringContaining('Managed by Decabill'),
      'addr eth0 203.0.113.99/32',
      'route 10.20.0.0/16 10.0.0.1 - -',
      'forward ipv4',
      'masq ipv4 eth0 10.0.0.0/16',
      '',
    ]);
    expect(addressDeleteCommand({ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' })).toBe(
      'ip addr del 203.0.113.99/32 dev eth0 2> /dev/null || true',
    );
    expect(
      routeDeleteCommand({
        destination: '10.20.0.0/16',
        gateway: '10.0.0.1',
        interface: 'enp7s0',
        metric: 5,
        family: 'ipv4',
      }),
    ).toBe('ip route del 10.20.0.0/16 via 10.0.0.1 dev enp7s0 metric 5 2> /dev/null || true');
  });

  (hasBash ? describe : describe.skip)('host behaviour (temporary directory, stubbed system tools)', () => {
    const dir = mockRoot;

    beforeEach(() => {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(`${dir}/etc/network`, { recursive: true });
    });

    afterAll(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    function run(script: string): { stdout: string; status: number | null } {
      const stubs = [
        `systemd-run() { echo "systemd-run $*" >> ${dir}/calls; }`,
        `systemctl() { echo "systemctl $*" >> ${dir}/calls; return 1; }`,
      ].join('\n');
      const result = spawnSync('bash', ['-c', `${stubs}\n${script}`], { encoding: 'utf-8' });

      return { stdout: result.stdout, status: result.status };
    }

    const pending = (suffix: string) => `${NETWORK_MANAGER_PENDING_DIR}/${CHANGE_ID}.${suffix}`;

    function change(apply: string) {
      return buildNetworkChangeScript({
        changeId: CHANGE_ID,
        rollbackSeconds: 120,
        files: [{ path: NETWORK_MANAGER_STATE_FILE, content: 'new\n' }],
        apply,
        rollback: `echo rollback >> ${dir}/log`,
      });
    }

    it('uses the temporary paths', () => {
      expect(NETWORK_MANAGER_STATE_FILE.startsWith(dir)).toBe(true);
    });

    it('applies, schedules the rollback and confirms', () => {
      writeFileSync(NETWORK_MANAGER_STATE_FILE, 'old\n');

      const applied = run(change(`echo applied >> ${dir}/log`));

      expect(applied.status).toBe(0);
      expect(isMarkerPresent(applied.stdout, NETWORK_CHANGE_APPLIED_MARKER)).toBe(true);
      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('new\n');
      expect(readFileSync(`${dir}/log`, 'utf-8')).toBe('applied\n');
      expect(readFileSync(`${dir}/calls`, 'utf-8')).toContain(
        `--unit=decabill-network-rollback-${CHANGE_ID} --on-active=120s`,
      );
      expect(existsSync(pending('pending'))).toBe(true);

      const confirmed = run(buildNetworkConfirmScript(CHANGE_ID));

      expect(isMarkerPresent(confirmed.stdout, NETWORK_CHANGE_CONFIRMED_MARKER)).toBe(true);
      expect(existsSync(pending('pending'))).toBe(false);
      expect(existsSync(pending('rollback.sh'))).toBe(false);
      expect(existsSync(pending('confirmed'))).toBe(true);
      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('new\n');
    });

    it('restores the previous state when the rollback fires', () => {
      writeFileSync(NETWORK_MANAGER_STATE_FILE, 'old\n');
      run(change('true'));

      spawnSync('bash', [pending('rollback.sh')], { encoding: 'utf-8' });

      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('old\n');
      expect(readFileSync(`${dir}/log`, 'utf-8')).toBe('rollback\n');
      expect(existsSync(pending('rolledback'))).toBe(true);
      expect(existsSync(pending('pending'))).toBe(false);
      expect(isMarkerPresent(run(buildNetworkConfirmScript(CHANGE_ID)).stdout, NETWORK_CHANGE_ROLLED_BACK_MARKER)).toBe(
        true,
      );
    });

    it('rolls back at once when the apply fails (stops at the first failing command)', () => {
      const failed = run(change(`false\necho should-not-run >> ${dir}/log`));

      expect(failed.status).toBe(3);
      expect(isMarkerPresent(failed.stdout, NETWORK_CHANGE_FAILED_MARKER)).toBe(true);
      // The file did not exist before: the rollback removes it again.
      expect(existsSync(NETWORK_MANAGER_STATE_FILE)).toBe(false);
      expect(readFileSync(`${dir}/log`, 'utf-8')).toBe('rollback\n');
      expect(existsSync(pending('rolledback'))).toBe(true);
    });

    it('refuses a second change while one holds the host lock', () => {
      // The outer shell holds the lock (another replica's change); the change script runs as its child.
      const result = spawnSync(
        'bash',
        ['-c', `exec 9> ${dir}/etc/network/change.lock; flock -n 9 || exit 9; bash -c "$1"`, '_', change('true')],
        { encoding: 'utf-8' },
      );

      expect(result.status).toBe(4);
      expect(isMarkerPresent(result.stdout, NETWORK_CHANGE_BUSY_MARKER)).toBe(true);
      expect(existsSync(pending('pending'))).toBe(false);
    });

    it('applies direct changes (firewall off) once under the host lock, without rollback timer', () => {
      const applied = run(
        buildNetworkDirectChangeScript({
          files: [{ path: NETWORK_MANAGER_STATE_FILE, content: 'staged\n' }],
          apply: `echo direct >> ${dir}/log`,
        }),
      );

      expect(isMarkerPresent(applied.stdout, NETWORK_CHANGE_APPLIED_MARKER)).toBe(true);
      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('staged\n');
      expect(readFileSync(`${dir}/log`, 'utf-8')).toBe('direct\n');
      expect(existsSync(`${dir}/calls`)).toBe(false);

      const failed = run(buildNetworkDirectChangeScript({ files: [], apply: 'false' }));

      expect(failed.status).toBe(3);
      expect(isMarkerPresent(failed.stdout, NETWORK_CHANGE_FAILED_MARKER)).toBe(true);
      expect(
        isMarkerPresent(
          run(buildNetworkDirectChangeScript({ files: [], apply: '' })).stdout,
          NETWORK_CHANGE_APPLIED_MARKER,
        ),
      ).toBe(true);

      const busy = spawnSync(
        'bash',
        [
          '-c',
          `exec 9> ${dir}/etc/network/change.lock; flock -n 9 || exit 9; bash -c "$1"`,
          '_',
          buildNetworkDirectChangeScript({ files: [], apply: 'true' }),
        ],
        { encoding: 'utf-8' },
      );

      expect(busy.status).toBe(4);
      expect(isMarkerPresent(busy.stdout, NETWORK_CHANGE_BUSY_MARKER)).toBe(true);
    });

    it('rolls back unconfirmed changes after a reboot (no timer left), but never confirmed ones', () => {
      writeFileSync(NETWORK_MANAGER_STATE_FILE, 'old\n');
      run(change('true'));

      const recovered = run(NETWORK_RECOVER_NOW_SCRIPT);

      expect(parseRecoveredChangeIds(recovered.stdout)).toEqual([CHANGE_ID]);
      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('old\n');
      expect(existsSync(pending('rolledback'))).toBe(true);
      expect(isMarkerPresent(run(buildNetworkConfirmScript(CHANGE_ID)).stdout, NETWORK_CHANGE_ROLLED_BACK_MARKER)).toBe(
        true,
      );

      // A confirmed change is left alone, also by a late timer.
      rmSync(`${dir}/etc/network/pending`, { recursive: true, force: true });
      run(change('true'));
      run(buildNetworkConfirmScript(CHANGE_ID));
      expect(existsSync(pending('confirmed'))).toBe(true);
      expect(parseRecoveredChangeIds(run(NETWORK_RECOVER_NOW_SCRIPT).stdout)).toEqual([]);
      expect(readFileSync(NETWORK_MANAGER_STATE_FILE, 'utf-8')).toBe('new\n');
    });

    it('skips changes whose rollback timer is still running', () => {
      run(change('true'));

      const result = spawnSync('bash', ['-c', `systemctl() { return 0; }\n${NETWORK_RECOVER_NOW_SCRIPT}`], {
        encoding: 'utf-8',
      });

      expect(parseRecoveredChangeIds(result.stdout)).toEqual([]);
      expect(existsSync(pending('pending'))).toBe(true);
    });

    it('applies the state file with the apply program (stubbed ip, sysctl and nft)', () => {
      const bin = join(dir, 'bin');

      mkdirSync(bin, { recursive: true });

      for (const tool of ['ip', 'sysctl', 'nft']) {
        writeFileSync(
          join(bin, tool),
          `#!/bin/bash\necho "${tool} $*" >> ${dir}/tools\nif [ "$1 $2" = "-f -" ]; then cat >> ${dir}/tools; fi\nexit 0\n`,
        );
        chmodSync(join(bin, tool), 0o755);
      }

      writeFileSync(
        NETWORK_MANAGER_STATE_FILE,
        renderNetworkStateFile({
          addresses: [{ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' }],
          routes: [
            { destination: '10.20.0.0/16', gateway: '10.0.0.1', interface: 'enp7s0', metric: 10, family: 'ipv4' },
          ],
          forwarding: { ipv4: true, ipv6: true },
          masquerades: [{ interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' }],
        }),
      );
      writeFileSync(join(dir, 'apply'), NETWORK_APPLY_PROGRAM);

      const result = spawnSync('bash', [join(dir, 'apply')], {
        encoding: 'utf-8',
        env: { ...process.env, PATH: `${bin}:${process.env['PATH']}` },
      });
      const tools = readFileSync(join(dir, 'tools'), 'utf-8');

      expect(result.status).toBe(0);
      expect(tools).toContain('ip addr replace 203.0.113.99/32 dev eth0');
      expect(tools).toContain('ip route replace 10.20.0.0/16 via 10.0.0.1 dev enp7s0 metric 10');
      expect(tools).toContain('sysctl -qw net.ipv4.ip_forward=1');
      expect(tools).toContain('sysctl -qw net.ipv6.conf.all.forwarding=1');
      expect(tools).toContain('ip saddr 10.0.0.0/16 oifname "eth0" masquerade');
      expect(tools).toContain('type nat hook postrouting priority 100; policy accept;');
    });

    it('removes the NAT table when no masquerade is left', () => {
      const bin = join(dir, 'bin');

      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, 'nft'), `#!/bin/bash\necho "nft $*" >> ${dir}/tools\n`);
      chmodSync(join(bin, 'nft'), 0o755);
      writeFileSync(join(dir, 'apply'), NETWORK_APPLY_PROGRAM);

      spawnSync('bash', [join(dir, 'apply')], { env: { ...process.env, PATH: `${bin}:${process.env['PATH']}` } });

      expect(readFileSync(join(dir, 'tools'), 'utf-8')).toBe('nft delete table inet decabill_nat\n');
    });
  });
});
