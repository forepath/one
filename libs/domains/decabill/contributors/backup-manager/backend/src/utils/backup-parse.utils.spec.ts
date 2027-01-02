import { backupErrorOfExit } from './backup-exit-codes.utils';
import { parseBackupHostResult } from './backup-parse.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'b'.repeat(64);
const line = (key: string, ...fields: string[]) =>
  `@${key}${fields.map((field) => ` :${Buffer.from(field).toString('base64')}`).join('')}`;

describe('host reports', () => {
  it('reads a finished backup', () => {
    const summary = JSON.stringify({
      snapshot_id: SNAP,
      total_files_processed: 12,
      total_bytes_processed: 1000,
      data_added_packed: 400,
    });
    const result = parseBackupHostResult(
      [
        `@@run ${RUN} exited 0`,
        Buffer.from('ok\u001b[31m red\u0007').toString('base64'),
        `@@progress ${Buffer.from('{"percent_done":0.426}').toString('base64')}`,
        line('os', 'debian', '13', 'x86_64'),
        line('initialized', '1'),
        line('project', 'shop', '/opt/compose/shop', '/opt/compose/shop/compose.yaml', 'shop_db', '/srv/data\n/x/../y'),
        line('project', 'evil', '/etc', '', '', ''),
        line('project', 'evil2', '/usr/share/x', '', '', ''),
        line('volume', 'shop_db', '/var/lib/docker/volumes/shop_db/_data'),
        line('volume', '$(id)', '/x'),
        line('snapshot', 'dump', summary, 'postgres', 'shop-db-1', 'shop', 'shop-db-1.postgres'),
        line('snapshot', 'files', summary),
        line('snapshot', 'files', '{"snapshot_id":"x; reboot"}'),
        line('warning', 'dump_failed:db'),
        line('warning', 'made_up:x'),
      ].join('\n'),
      RUN,
    );

    expect(result).toMatchObject({
      state: 'exited',
      exitCode: 0,
      log: 'ok red',
      progress: 43,
      initialized: true,
      filesTotal: 12,
      bytesTotal: 2000,
      bytesAdded: 800,
      warnings: ['dump_failed:db'],
    });
    expect(result.snapshots).toHaveLength(2);
    // Compared before an import.
    expect(result.snapshots[0]).toMatchObject({ kind: 'dump', size: 1000 });
    expect(result.manifest.volumes).toEqual([{ name: 'shop_db', mountpoint: '/var/lib/docker/volumes/shop_db/_data' }]);
    expect(result.manifest.projects).toEqual([
      {
        name: 'shop',
        directory: '/opt/compose/shop',
        configFiles: ['/opt/compose/shop/compose.yaml'],
        volumes: ['shop_db'],
        binds: ['/srv/data'],
      },
    ]);
  });

  it('survives garbage', () => {
    expect(parseBackupHostResult(undefined, RUN).state).toBe('unknown');
    expect(parseBackupHostResult('@snapshot :%%%\n@@finished x', RUN).finishedCode).toBe(1);
    expect(backupErrorOfExit(23, 'backup_failed')).toBe('target_login_failed');
    expect(backupErrorOfExit(1, 'backup_failed')).toBe('backup_failed');
  });
});
