import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import { createSwarmRuns, dump, restoreInput, RUN, SNAP, warningsOf } from '../../testing/backup-swarm.testing';

import { buildRestoreFinishScript } from './backup-restore-finish-script.utils';
import { buildRestoreScript } from './backup-restore-script.utils';

describe('end of a server restore after the restart', () => {
  let host: BackupFakeHost;
  const { restore } = createSwarmRuns(() => host);

  afterEach(() => host.remove());

  it('takes the lock of the server after the restart', () => {
    host = new BackupFakeHost();
    const began = Date.now();

    host.run(
      `( exec 9> /run/decabill-backup.lock; flock 9; /usr/bin/sleep 2 ) > /dev/null 2>&1 &\n/usr/bin/sleep 0.5\n${buildRestoreFinishScript(restoreInput)}`,
      RUN,
    );
    expect(Date.now() - began).toBeGreaterThan(1900);
  });

  it('leaves an hour for the imports, however long it waits for the lock', () => {
    const wait = Number(/flock -w (\d+) 8/.exec(buildRestoreFinishScript(restoreInput))?.[1]);
    const limit = Number(/TimeoutStartSec=(\d+)/.exec(buildRestoreScript({ ...restoreInput, scope: 'server' }))?.[1]);

    expect(limit - wait).toBeGreaterThanOrEqual(3600);
  });

  it.each([
    ['stopping', null, 'goes on afterwards'],
    ['running', '1', ''],
  ])('never reports success when it is cut off while the server is %s', (state, finished, line) => {
    host = new BackupFakeHost();
    host.write('bin/systemctl', `#!/bin/bash\n[ "$1" != is-system-running ] || echo ${state}\n`, 0o755);
    const script = buildRestoreFinishScript(restoreInput).replace(
      'log "Restore finished"',
      () => 'true; kill -TERM $$; sleep 1',
    );
    const report = join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.finished`);

    host.run(script, RUN);
    expect(existsSync(report) ? readFileSync(report, 'utf-8').trim() : null).toBe(finished);
    expect(readFileSync(join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.log`), 'utf-8')).toContain(line);

    // The next start of the server completes it.
    if (finished === null) {
      host.run(buildRestoreFinishScript(restoreInput), RUN);
      expect(readFileSync(report, 'utf-8').trim()).toBe('0');
    }
  });

  it('keeps the exports of swarm services after the restart', () => {
    host = new BackupFakeHost();
    const tmp = `${host.root}/var/lib/decabill/backup-manager/tmp/${RUN}`;

    spawnSync('mkdir', ['-p', tmp]);
    spawnSync('bash', [
      '-c',
      `echo x > ${tmp}/${dump.file}; echo "${SNAP}|postgres|a||${dump.file}|shop_db|v" > ${tmp}/list`,
    ]);

    expect(warningsOf(restore({ scope: 'server' }, buildRestoreFinishScript).result)).toEqual([
      'swarm_service_not_running:shop_db',
    ]);
    expect(host.exports()).toEqual([dump.file]);
  });
});
