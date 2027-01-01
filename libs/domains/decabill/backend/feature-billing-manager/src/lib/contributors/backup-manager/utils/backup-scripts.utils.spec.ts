import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BACKUP_TOOL_DOWNLOADS } from '../constants/backup-manager.constants';

import {
  buildBackupBrowseInput,
  buildBackupBrowseScript,
  buildBackupInstallScript,
  buildBackupRecoverScript,
  buildBackupStartScript,
  buildBackupStatusScript,
  buildBackupStopScript,
  buildBackupTargetTestScript,
  buildBackupUninstallScript,
} from './backup-host-script.utils';
import { isSystemPath } from './backup-path.utils';
import {
  buildRestoreFinishScript,
  buildRestoreScript,
  escapeResticPattern,
  type RestoreScriptInput,
} from './backup-restore-script.utils';
import { buildBackupCleanupScript, buildBackupRunScript, type BackupScriptInput } from './backup-run-script.utils';
import {
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_DISCONNECT_COMMANDS,
  CONTAINER_DUMP_COMMANDS,
  CONTAINER_IMPORT_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_READY_COMMANDS,
  CONTAINER_TASK_DUMP_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
  quoteLines,
} from './backup-shell.utils';
import { buildTargetEnv, targetLocation } from './backup-target.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'a'.repeat(64);
const syntax = (script: string, shell = 'bash') => {
  const result = spawnSync(shell, ['-n'], { input: script, encoding: 'utf-8' });

  return `${result.status}${result.stderr}`;
};
const backup: BackupScriptInput = {
  runId: RUN,
  entireServer: true,
  paths: ["/srv/it's; rm -rf /"],
  excludes: ['*.tmp'],
  projects: ['shop'],
  volumes: ['shop_db'],
  stopContainers: true,
  pauseSeconds: null,
  createSet: true,
  check: true,
};
const restore: RestoreScriptInput = {
  runId: RUN,
  scope: 'projects',
  filesSnapshot: SNAP,
  paths: ["/srv/a'b", '/srv/[x]*'],
  folder: null,
  projects: [
    {
      name: 'shop',
      directory: '/opt/compose/shop',
      configFiles: ['/opt/compose/shop/compose.yaml', '/srv/extra.yaml'],
      volumes: ['shop_db'],
      binds: ['/srv/data'],
    },
  ],
  volumes: [{ name: 'shop_db', mountpoint: '/var/lib/docker/volumes/shop_db/_data' }],
  dumps: [
    { snapshotId: SNAP, file: 'shop-db-1.postgres', engine: 'postgres', container: 'shop-db-1', project: 'shop' },
  ],
  importDatabases: true,
  overwrite: false,
  os: { id: 'debian', version: '13', arch: 'x86_64' },
};

describe('backup host scripts', () => {
  it.each([
    ['backup', buildBackupRunScript(backup)],
    ['backup of parts', buildBackupRunScript({ ...backup, entireServer: false, check: false, createSet: false })],
    ['backup with a pause', buildBackupRunScript({ ...backup, stopContainers: false, pauseSeconds: 60 })],
    ['cleanup', buildBackupCleanupScript({ runId: RUN, snapshotIds: [SNAP], purgeLocation: null })],
    ['purge', buildBackupCleanupScript({ runId: RUN, snapshotIds: [], purgeLocation: 'T:x/y' })],
    ['restore files', buildRestoreScript({ ...restore, scope: 'files' })],
    ['restore dump', buildRestoreScript({ ...restore, scope: 'dump', folder: '/srv/x y' })],
    ['restore projects', buildRestoreScript(restore)],
    ['restore volumes', buildRestoreScript({ ...restore, scope: 'volumes', projects: [] })],
    ['restore server', buildRestoreScript({ ...restore, scope: 'server' })],
    ['restore finish', buildRestoreFinishScript({ ...restore, scope: 'server' })],
    ['install', buildBackupInstallScript()],
    ['uninstall', buildBackupUninstallScript()],
    ['start', buildBackupStartScript(RUN, 'true')],
    ['status', buildBackupStatusScript(RUN)],
    ['stop', buildBackupStopScript(RUN)],
    ['recover', buildBackupRecoverScript(RUN)],
    ['target test', buildBackupTargetTestScript(RUN, 'T:a/b')],
    ['browse', buildBackupBrowseScript(RUN, SNAP, 100)],
  ])('%s is valid bash', (_name, script) => {
    expect(syntax(script)).toBe('0');
  });

  it.each(
    [
      CONTAINER_DUMP_COMMANDS,
      CONTAINER_IMPORT_COMMANDS,
      CONTAINER_READY_COMMANDS,
      CONTAINER_DISCONNECT_COMMANDS,
      CONTAINER_TASK_IMPORT_COMMANDS,
      CONTAINER_TASK_DUMP_COMMANDS,
      CONTAINER_CLOSE_COMMANDS,
      CONTAINER_OPEN_COMMANDS,
    ].flatMap((commands) => Object.values(commands)),
  )('container command is valid sh: %s', (command) => {
    expect(syntax(command, 'sh')).toBe('0');
  });

  it('quotes names and paths', () => {
    expect(buildBackupRunScript(backup)).toContain(`'/srv/it'\\''s; rm -rf /'`);
    expect(escapeResticPattern('/srv/[x]*?\\')).toBe('/srv/\\[x\\]\\*\\?\\\\');
    expect(escapeResticPattern('/srv/$HOME ')).toBe('/srv/$$HOME[ ]');
  });

  it('hands the folder to browse over stdin exactly as it is', () => {
    const path = `/srv/it's $HOME $(id) [x]`;
    const script = `eval "$(cat)"; printf '%s|%s' "$RESTIC_PASSWORD" "$BROWSE_PATH"`;
    const input = buildBackupBrowseInput(`export RESTIC_PASSWORD='pw'\n`, path);

    expect(spawnSync('bash', ['-c', script], { encoding: 'utf-8', input }).stdout).toBe(`pw|${path}`);
    expect(buildBackupBrowseScript(RUN, SNAP, 100)).toContain(`${SNAP} "$BROWSE_PATH"`);
  });

  it.each([
    [['ssh-ed25519 A'], 'ssh-ed25519'],
    [['ssh-rsa A'], 'rsa-sha2-256 rsa-sha2-512 ssh-rsa'],
    [
      ['ssh-ed25519 A', 'ssh-rsa B', 'ecdsa-sha2-nistp256 C', 'ssh-rsa D'],
      'ecdsa-sha2-nistp256 rsa-sha2-256 rsa-sha2-512 ssh-rsa ssh-ed25519',
    ],
    [['sk-ssh-ed25519@openssh.com A'], 'sk-ssh-ed25519@openssh.com'],
  ])('negotiates only the types of the stored host keys %j', (keys, algorithms) => {
    const scripts = [buildBackupTargetTestScript(RUN, 'T:a/b'), buildBackupRunScript(backup)];

    for (const script of scripts) {
      const helper = /^host_key_algorithms\(\) \{[\s\S]*?\}'; \}$/m.exec(script)?.[0] ?? '';
      const input = `${keys.join('\n')}\n`;

      expect(
        spawnSync('bash', ['-c', `${helper}\nhost_key_algorithms`], { encoding: 'utf-8', input }).stdout.trim(),
      ).toBe(algorithms);
      expect(script).toContain('export RCLONE_CONFIG_T_HOST_KEY_ALGORITHMS');
    }
  });

  it.each(['ssh: handshake failed: knownhosts: key mismatch', 'ssh: no common algorithm for host key; we offered: []'])(
    'reports a changed or missing host key: %s',
    (message) => {
      const helper = /^target_error\(\) \{[\s\S]*?^\}$/m.exec(buildBackupTargetTestScript(RUN, 'T:a/b'))?.[0] ?? '';
      const script = `die() { exit "$1"; }\n${helper}\ntarget_error "$F" 1 other`;
      const run = spawnSync('bash', ['-c', `F=$(mktemp); cat > "$F"; trap 'rm -f "$F"' EXIT\n${script}`], {
        encoding: 'utf-8',
        input: message,
      });

      expect(run.status).toBe(24);
    },
  );

  it('keeps lists, keys and passwords exactly as they are', () => {
    const entries = ['/srv/a b', "/srv/it's", '/srv/$HOME', '/srv/end '];
    const run = (script: string) => spawnSync('bash', ['-c', script], { encoding: 'utf-8' }).stdout;

    expect(run(`printf '%s\\n' ${quoteLines(entries)}`)).toBe(`${entries.join('\n')}\n`);

    const privateKey = '-----BEGIN KEY-----\nabc\n-----END KEY-----';
    const env = buildTargetEnv({
      type: 'sftp',
      config: { host: 'h', username: 'u', hostKeys: ['ssh-ed25519 AAAA', 'ssh-rsa BBBB'] },
      credentials: { privateKey, password: " p'w " },
    });

    expect(run(`${env}printf '%s|%s|%s' "$T_KEY" "$T_PASS_PLAIN" "$T_HOST_KEYS"`)).toBe(
      `${privateKey}| p'w |ssh-ed25519 AAAA\nssh-rsa BBBB`,
    );
    expect(buildBackupRunScript(backup)).toContain("'/proc/*\n/sys/*\n");
  });

  it('gives restored folders the owner and mode of the backup', () => {
    const helper = /^dir_attributes\(\) \{[\s\S]*?^\}$/m.exec(buildRestoreScript(restore))?.[0] ?? '';
    // drwxrws--T of 999:998 as restic lists it.
    const node = JSON.stringify({
      name: 'x',
      type: 'dir',
      uid: 999,
      gid: 998,
      mode: 2147483648 + 4194304 + 1048576 + 504,
    });
    const script = `SNAP=s; r() { printf '%s\\n' '{"paths":[]}' '${node}'; }; chown() { echo "chown $*"; }; chmod() { echo "chmod $*"; }; guarded() { "$@"; }
${helper}
dir_attributes /a /b`;

    expect(spawnSync('bash', ['-c', script], { encoding: 'utf-8' }).stdout).toBe(
      'chown 999:998 -- /b\nchmod 3770 -- /b\n',
    );
  });

  it('accepts only uuids as run ids', () => {
    expect(() => buildBackupStatusScript('x; reboot')).toThrow();
    expect(() => buildBackupStartScript('../a', 'true')).toThrow();
  });

  it('starts every script with a command that fits into one argument', () => {
    const names = Array.from(
      { length: 300 },
      (_, index) => `/srv/${createHash('sha256').update(`${index}`).digest('hex')}`,
    );

    for (const scope of ['files', 'volumes', 'projects', 'server'] as const) {
      const command = buildBackupStartScript(RUN, buildRestoreScript({ ...restore, scope, paths: names }));

      expect(Buffer.byteLength(command)).toBeLessThan(112 * 1024);
    }
  });

  it('unpacks the script of a run in its place', () => {
    const dir = mkdtempSync(join(tmpdir(), 'backup-start-'));
    const file = join(dir, 'run.sh');
    const command = buildBackupStartScript(RUN, `false | true || echo "pipefail $0 $# 'ä'"\nexit 7`);

    writeFileSync(file, Buffer.from(/printf '%s' '([A-Za-z0-9+/=]+)'/.exec(command)?.[1] ?? '', 'base64'));

    const done = spawnSync('bash', [file], { encoding: 'utf-8' });

    expect(done).toMatchObject({ status: 7, stdout: `pipefail ${file} 0 'ä'\n`, stderr: '' });
    expect(readFileSync(file, 'utf-8')).toContain('exit 7');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual(['run.sh']);
    rmSync(dir, { recursive: true });
  });

  it('compares the system before a server restore changes anything', () => {
    const script = buildRestoreScript({ ...restore, scope: 'server' });

    expect(script.indexOf('os_mismatch') === -1 && script.indexOf('die 33')).toBeGreaterThan(0);
    expect(script.indexOf('die 33')).toBeLessThan(script.indexOf('Stopping the services'));
  });

  it('downloads over https with a checksum for both processors', () => {
    for (const tools of Object.values(BACKUP_TOOL_DOWNLOADS)) {
      for (const tool of Object.values(tools)) {
        expect(tool.url).toMatch(/^https:/);
        expect(tool.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(buildBackupInstallScript()).toContain(tool.sha256);
      }
    }
  });

  it('refuses system folders as original restore place', () => {
    for (const path of ['/', '/usr', '/usr/bin/env', '/etc', '/boot/x', '/var/lib', '/run/a']) {
      expect(isSystemPath(path)).toBe(true);
    }

    for (const path of ['/srv', '/etc/nginx', '/var/www', '/home/a', '/userdata']) {
      expect(isSystemPath(path)).toBe(false);
    }
  });
});

describe('target environment', () => {
  it('survives shell evaluation unchanged and keeps secrets out of the config', () => {
    const password = `a'b"c$(id)\`x\`\\`;
    const env = buildTargetEnv(
      { type: 'ftps', config: { host: 'h', username: 'u', implicitTls: true }, credentials: { password } },
      { path: 'decabill-backups/i/s', password: 'set' },
    );
    const result = spawnSync(
      'bash',
      ['-c', `${env}printf '%s|%s|%s' "$T_PASS_PLAIN" "$RESTIC_REPOSITORY" "$RCLONE_CONFIG_T_PORT"`],
      {
        encoding: 'utf-8',
      },
    );

    expect(result.stdout).toBe(`${password}|rclone:T:decabill-backups/i/s|990`);
    expect(env).toContain('RCLONE_CONFIG_T_TLS=');
  });

  it('builds locations per type', () => {
    expect(targetLocation({ type: 's3', config: { bucket: 'b', path: '/p/' } }, 'f')).toBe('T:b/p/f');
    expect(targetLocation({ type: 'sftp', config: { path: '/data/' } }, 'f')).toBe('T:/data/f');
    expect(targetLocation({ type: 'webdav', config: {} }, 'f')).toBe('T:f');
  });
});
