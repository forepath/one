import type { RestoreScriptInput } from '../types/backup-scripts.types';
import { parseBackupHostResult } from '../utils/backup-parse.utils';
import { buildRestoreScript } from '../utils/scripts/backup-restore-script.utils';
import { buildBackupRunScript } from '../utils/scripts/backup-run-script.utils';

import { BackupFakeHost, type FakeContainer } from './backup-fake-host.testing';

/** Ready-made containers, exports and scripts for the specs about servers with swarm tasks. */
export const RUN = '11111111-2222-4333-8444-555555555555';
export const SNAP = 'a'.repeat(64);
export const VOLUME = 'volume|true|shop_db|@/data/volumes/shop_db/_data|/var/lib/postgresql/data';
export const task = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'task1',
  name: 'shop_db.1.abc',
  top: 'postgres',
  labels: { 'com.docker.swarm.task.id': 'abc', 'com.docker.swarm.service.name': 'shop_db' },
  mounts: [VOLUME],
  ...extra,
});
export const plain = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'plain1',
  name: 'old-db-1',
  top: 'postgres',
  labels: { 'com.docker.compose.project': 'old', 'com.docker.compose.project.working_dir': '@/srv/old' },
  mounts: [VOLUME],
  ...extra,
});
/** Last line of an export, as the imports of the fake host show it. */
export const COMPLETE = '-- PostgreSQL database cluster dump complete ';
export const dump = {
  snapshotId: SNAP,
  file: 'shop_db.1.abc.postgres',
  engine: 'postgres' as const,
  container: 'shop_db.1.abc',
  project: null,
};

export const backupScript = (stopContainers: boolean, pauseSeconds: number | null = null): string =>
  buildBackupRunScript({
    runId: RUN,
    entireServer: false,
    paths: [],
    excludes: [],
    projects: [],
    volumes: ['shop_db'],
    stopContainers,
    pauseSeconds,
    createSet: false,
    check: false,
  });
export const restoreInput: RestoreScriptInput = {
  runId: RUN,
  scope: 'volumes',
  filesSnapshot: SNAP,
  paths: [],
  folder: null,
  projects: [],
  volumes: [{ name: 'shop_db', mountpoint: '/backup/shop_db' }],
  dumps: [],
  importDatabases: true,
  overwrite: true,
  os: null,
};

export const warningsOf = (result: string): string[] => parseBackupHostResult(result, RUN).warnings;

type HostRun = ReturnType<BackupFakeHost['run']>;

/** Runs the scripts on the server of the test. */
export function createSwarmRuns(host: () => BackupFakeHost): {
  backup(stopContainers?: boolean): HostRun;
  restore(extra?: Partial<RestoreScriptInput>, build?: (input: RestoreScriptInput) => string): HostRun;
} {
  return {
    backup: (stopContainers = true) => host().run(backupScript(stopContainers), RUN),
    restore: (extra = {}, build = buildRestoreScript) => host().run(build({ ...restoreInput, ...extra }), RUN),
  };
}
