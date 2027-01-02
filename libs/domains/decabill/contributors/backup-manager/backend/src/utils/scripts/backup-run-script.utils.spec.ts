import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import { createSwarmRuns, plain, RUN, SNAP, task, warningsOf } from '../../testing/backup-swarm.testing';
import { parseBackupHostResult } from '../backup-parse.utils';

describe('backup of a server with swarm tasks', () => {
  let host: BackupFakeHost;
  const { backup } = createSwarmRuns(() => host);

  afterEach(() => host.remove());

  it('leaves tasks running, exports their databases and names each service once', () => {
    host = new BackupFakeHost([task(), task({ id: 'task2', name: 'shop_db.2.def' }), plain()], ['shop_db']);

    const { code, actions, result } = backup();
    const report = parseBackupHostResult(result, RUN);

    expect(code).toBe(0);
    expect(actions).toEqual([
      // A login that an interrupted restore left would be part of the export.
      'clean old-db-1',
      'clean shop_db.1.abc',
      'clean shop_db.2.def',
      'stop old-db-1',
      'copy files',
      'start old-db-1',
    ]);
    expect(report.warnings).toEqual(['swarm_task_not_stopped:shop_db']);
    // The exports stay the source for a restore: not everything was stopped.
    expect(report.manifest.containersStopped).toBe(false);
    expect(report.snapshots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ container: 'shop_db.1.abc', service: 'shop_db', volume: 'shop_db', project: null }),
        {
          id: SNAP,
          kind: 'dump',
          engine: 'postgres',
          container: 'old-db-1',
          project: 'old',
          file: 'old-db-1.postgres',
        },
      ]),
    );
  });

  it('works as before without tasks, and without a note when nothing was to be stopped', () => {
    host = new BackupFakeHost([plain()], ['shop_db']);
    const { actions, result } = backup();

    expect(actions).toEqual(['clean old-db-1', 'stop old-db-1', 'copy files', 'start old-db-1']);
    expect(parseBackupHostResult(result, RUN)).toMatchObject({ warnings: [], manifest: { containersStopped: true } });

    host.set(task());
    expect(warningsOf(backup(false).result)).toEqual([]);
  });

  it('says so when the login of an earlier restore could not be removed', () => {
    host = new BackupFakeHost([task()], ['shop_db']);
    host.write('clean-code', '4');

    expect(warningsOf(backup(false).result)).toEqual(['restore_login_left:shop_db.1.abc']);
  });
});
