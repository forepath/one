import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BackupHostResult } from '../types/backup-results.types';
import type { RestoreScriptInput } from '../types/backup-scripts.types';
import { parseBackupHostResult } from '../utils/backup-parse.utils';
import { buildRestoreScript } from '../utils/scripts/backup-restore-script.utils';
import { buildBackupRunScript } from '../utils/scripts/backup-run-script.utils';

import { BackupFakeHost, type FakeContainer } from './backup-fake-host.testing';

/** A volume that the Containers add-on locks to its node, and the scripts of the add-on on it. */
export const RUN = '11111111-2222-4333-8444-555555555555';
export const SNAP = 'a'.repeat(64);
export const ID = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
export const VOLUME = `dcb_${ID.replace(/-/g, '')}`;
export const DATA = `/var/lib/decabill/volumes/${ID}/data`;
export const META = `{"id":"${ID}","stack":"shop","service":"db","volume":"data"}`;
export const task = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'task1',
  name: 'shop_db.1.abc',
  labels: { 'com.docker.swarm.task.id': 'abc', 'com.docker.swarm.service.name': 'shop_db' },
  mounts: [`volume|true|${VOLUME}|@/data/volumes/${VOLUME}/_data|/data`],
  ...extra,
});

type HostRun = ReturnType<BackupFakeHost['run']>;
type LockedBackup = HostRun & { report: BackupHostResult; files: string[] };
type LockedRestore = HostRun & { warnings: string[] };

/** Runs the scripts on the server of the test. */
export function createLockedRuns(host: () => BackupFakeHost): {
  backup(volumes?: string[], entireServer?: boolean): LockedBackup;
  restore(extra?: Partial<RestoreScriptInput>): LockedRestore;
} {
  const backup = (volumes = [VOLUME], entireServer = false): LockedBackup => {
    const done = host().run(
      buildBackupRunScript({
        runId: RUN,
        entireServer,
        paths: [],
        excludes: [],
        projects: [],
        volumes: entireServer ? [] : volumes,
        stopContainers: false,
        pauseSeconds: null,
        createSet: false,
        check: false,
      }),
      RUN,
    );
    const uploaded = join(host().root, 'uploaded');

    return {
      ...done,
      report: parseBackupHostResult(host().report(done.result), RUN),
      files: existsSync(uploaded)
        ? readFileSync(uploaded, 'utf-8').replaceAll(host().root, '').split('\n').filter(Boolean)
        : [],
    };
  };
  const restore = (extra: Partial<RestoreScriptInput> = {}): LockedRestore => {
    const done = host().run(
      buildRestoreScript({
        runId: RUN,
        scope: 'volumes',
        filesSnapshot: SNAP,
        paths: [],
        folder: null,
        projects: [],
        volumes: [{ name: VOLUME, mountpoint: DATA, id: ID }],
        dumps: [],
        importDatabases: false,
        overwrite: true,
        os: null,
        ...extra,
      }),
      RUN,
    );

    return { ...done, warnings: parseBackupHostResult(done.result, RUN).warnings };
  };

  return { backup, restore };
}
