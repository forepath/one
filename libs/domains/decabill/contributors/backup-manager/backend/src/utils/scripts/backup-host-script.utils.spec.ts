import { readFileSync } from 'fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'path';

import {
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_DISCONNECT_COMMANDS,
  CONTAINER_DUMP_COMMANDS,
  CONTAINER_IMPORT_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_READY_COMMANDS,
  CONTAINER_TASK_DUMP_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
} from '../../constants/backup-container-commands.constants';
import { BACKUP_TOOL_DOWNLOADS } from '../../constants/backup-tools.constants';
import { backupInput, restoreInput, RUN, SNAP, syntax } from '../../testing/backup-script-inputs.testing';

import { buildBackupCleanupScript } from './backup-cleanup-script.utils';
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
import { buildRestoreFinishScript } from './backup-restore-finish-script.utils';
import { buildRestoreScript } from './backup-restore-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

describe('scripts that run on the server', () => {
  it.each([
    ['backup', buildBackupRunScript(backupInput)],
    ['backup of parts', buildBackupRunScript({ ...backupInput, entireServer: false, check: false, createSet: false })],
    ['backup with a pause', buildBackupRunScript({ ...backupInput, stopContainers: false, pauseSeconds: 60 })],
    ['cleanup', buildBackupCleanupScript({ runId: RUN, snapshotIds: [SNAP], purgeLocation: null })],
    ['purge', buildBackupCleanupScript({ runId: RUN, snapshotIds: [], purgeLocation: 'T:x/y' })],
    ['restore files', buildRestoreScript({ ...restoreInput, scope: 'files' })],
    ['restore dump', buildRestoreScript({ ...restoreInput, scope: 'dump', folder: '/srv/x y' })],
    ['restore projects', buildRestoreScript(restoreInput)],
    ['restore volumes', buildRestoreScript({ ...restoreInput, scope: 'volumes', projects: [] })],
    ['restore server', buildRestoreScript({ ...restoreInput, scope: 'server' })],
    ['restore finish', buildRestoreFinishScript({ ...restoreInput, scope: 'server' })],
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

  it('hands the folder to browse over stdin exactly as it is', () => {
    const path = `/srv/it's $HOME $(id) [x]`;
    const script = `eval "$(cat)"; printf '%s|%s' "$RESTIC_PASSWORD" "$BROWSE_PATH"`;
    const input = buildBackupBrowseInput(`export RESTIC_PASSWORD='pw'\n`, path);

    expect(spawnSync('bash', ['-c', script], { encoding: 'utf-8', input }).stdout).toBe(`pw|${path}`);
    expect(buildBackupBrowseScript(RUN, SNAP, 100)).toContain(`${SNAP} "$BROWSE_PATH"`);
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
      const command = buildBackupStartScript(RUN, buildRestoreScript({ ...restoreInput, scope, paths: names }));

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

  it('downloads over https with a checksum for both processors', () => {
    for (const tools of Object.values(BACKUP_TOOL_DOWNLOADS)) {
      for (const tool of Object.values(tools)) {
        expect(tool.url).toMatch(/^https:/);
        expect(tool.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(buildBackupInstallScript()).toContain(tool.sha256);
      }
    }
  });
});
