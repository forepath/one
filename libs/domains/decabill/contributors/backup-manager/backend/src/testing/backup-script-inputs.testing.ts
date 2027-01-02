import { spawnSync } from 'node:child_process';

import type { BackupScriptInput, RestoreScriptInput } from '../types/backup-scripts.types';

export const RUN = '11111111-2222-4333-8444-555555555555';
export const SNAP = 'a'.repeat(64);

/** `0` when the shell can read the script. */
export const syntax = (script: string, shell = 'bash'): string => {
  const result = spawnSync(shell, ['-n'], { input: script, encoding: 'utf-8' });

  return `${result.status}${result.stderr}`;
};

export const backupInput: BackupScriptInput = {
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
export const restoreInput: RestoreScriptInput = {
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
