import { restoreScriptInput } from './backup-restore-input.utils';
import { normalizeSelection } from './backup-restore-selection.utils';

const contents = { entireServer: false, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const DUMP = 'd'.repeat(64);
const run = {
  contents: { ...contents, entireServer: true },
  snapshots: [
    { id: 'f'.repeat(64), kind: 'files' as const },
    {
      id: DUMP,
      kind: 'dump' as const,
      engine: 'postgres' as const,
      container: 'db',
      project: 'shop',
      file: 'db.postgres',
    },
  ],
  manifest: {
    osId: 'debian',
    osVersion: '13',
    arch: 'x86_64',
    projects: [{ name: 'shop', directory: '/opt/compose/shop', configFiles: [], volumes: ['shop_data'], binds: [] }],
    volumes: [
      { name: 'shop_data', mountpoint: '/var/lib/docker/volumes/shop_data/_data' },
      { name: 'other', mountpoint: '/var/lib/docker/volumes/other/_data' },
    ],
    looseContainers: [],
    containersStopped: false,
  },
};

describe('input of a restore script', () => {
  it('hands the script the volumes and exports of the selected projects only', () => {
    const selection = normalizeSelection({ scope: 'projects', entries: ['shop'] }, run);
    const input = restoreScriptInput({ id: 'r', selection }, run as never);

    expect(input.volumes.map((volume) => volume.name)).toEqual(['shop_data']);
    expect(input.dumps.map((dump) => dump.snapshotId)).toEqual([DUMP]);
  });

  it('tells the script the folders of all containers in the backup, whatever is restored', () => {
    const manifest = {
      ...run.manifest,
      projects: [{ name: 'shop', directory: '/srv/shop', volumes: [], binds: ['/srv/films', '/srv/shop'] }],
      volumes: [
        { name: 'plain', mountpoint: '/mnt/plain' },
        { name: 'nowhere', mountpoint: '' },
      ],
    };
    const selection = normalizeSelection({ scope: 'files', entries: ['/etc/hosts'] }, run);

    expect(restoreScriptInput({ id: 'r', selection }, { ...run, manifest } as never).containerFolders).toEqual([
      '/srv/shop',
      '/srv/films',
      '/mnt/plain',
    ]);
  });
});
