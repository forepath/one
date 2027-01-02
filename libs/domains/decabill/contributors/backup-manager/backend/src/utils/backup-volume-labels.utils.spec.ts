import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BackupFakeHost } from '../testing/backup-fake-host.testing';
import type { BackupProjectRef, BackupVolumeRef } from '../types/backup-records.types';

import { parseBackupHostResult } from './backup-parse.utils';
import { restoreScriptInput } from './backup-restore-input.utils';
import { parseVolumeLabels, volumeOrigin } from './backup-volume-labels.utils';
import { buildRestoreScript } from './scripts/backup-restore-script.utils';
import { buildBackupRunScript } from './scripts/backup-run-script.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const REF = '99999999-2222-4333-8444-555555555555';
const PROJECT: BackupProjectRef = {
  name: 'as-wiki',
  directory: '/opt/compose/as-wiki',
  configFiles: ['/opt/compose/as-wiki/compose.yaml'],
  volumes: ['as-wiki_data'],
  binds: [],
};
const OWNER = { 'io.decabill.owner': 'application-store', 'io.decabill.owner-ref': REF };
const COMPOSE = { 'com.docker.compose.project': 'as-wiki', 'com.docker.compose.volume': 'data' };
const args = (labels: Record<string, string>) =>
  Object.entries(labels).flatMap(([name, value]) => ['--label', `${name}=${value}`]);
const file = (volume = '  data:\n    labels:\n', ref = REF) =>
  `name: as-wiki\nservices:\n  app:\n    labels:\n      io.decabill.owner: application-store\n      io.decabill.owner-ref: "${REF}"\n    volumes:\n      - data:/data\nvolumes:\n${volume}      io.decabill.owner: application-store\n      io.decabill.owner-ref: '${ref}'\n`;

describe('volume labels', () => {
  let host: BackupFakeHost | undefined;

  afterEach(() => {
    host?.remove();
    host = undefined;
  });

  it('takes over only known labels with a harmless value', () => {
    const text = [
      'com.docker.compose.project="shop"',
      'com.docker.compose.config-hash="abc"',
      'com.docker.compose.volume="x\\n--driver"',
      'com.docker.stack.namespace="$(id)"',
      'io.decabill.volume.id="1"',
      'io.decabill.owner="application-store"',
      '__proto__="x"',
      'com.docker.compose.volume="cut o',
    ].join('\n');

    expect(parseVolumeLabels(text)).toEqual({ 'com.docker.compose.project': 'shop' });
    expect(parseVolumeLabels(`${text}\nio.decabill.owner-ref="${REF}"`)).toEqual({
      'com.docker.compose.project': 'shop',
      ...OWNER,
    });
  });

  it('records the labels of a volume in the backup', () => {
    host = new BackupFakeHost([], ['as-wiki_data']);
    host.write(
      'labels-as-wiki_data',
      Object.entries({ ...COMPOSE, ...OWNER })
        .map(([name, value]) => `${name}="${value}"\n`)
        .join(''),
    );
    const { result } = host.run(
      buildBackupRunScript({
        runId: RUN,
        entireServer: false,
        paths: [],
        excludes: [],
        projects: [],
        volumes: ['as-wiki_data'],
        stopContainers: false,
        pauseSeconds: null,
        createSet: false,
        check: false,
      }),
      RUN,
    );

    expect(parseBackupHostResult(result, RUN).manifest.volumes).toEqual([
      expect.objectContaining({ name: 'as-wiki_data', labels: { ...COMPOSE, ...OWNER } }),
    ]);
  });

  it('knows the origin of a volume only when it is unambiguous', () => {
    const volume = { name: 'as-wiki_data', mountpoint: '/x' };

    expect(volumeOrigin(volume, [PROJECT])).toEqual({ project: 'as-wiki', key: 'data', file: PROJECT.configFiles[0] });
    expect(volumeOrigin(volume, [PROJECT, { ...PROJECT, name: 'as' }])).toBeUndefined();
    expect(volumeOrigin(volume, [{ ...PROJECT, configFiles: ['/a.yaml', '/b.yaml'] }])).toBeUndefined();
    expect(volumeOrigin({ ...volume, name: 'other' }, [{ ...PROJECT, volumes: ['other'] }])).toBeUndefined();
  });

  const created = (volume: Partial<BackupVolumeRef>, compose?: string) => {
    host = new BackupFakeHost();

    if (compose) host.write('compose.yaml', compose);

    const input = restoreScriptInput(
      {
        id: RUN,
        selection: {
          scope: 'volumes',
          entries: ['as-wiki_data'],
          folder: null,
          importDatabases: false,
          overwrite: false,
        },
      } as never,
      {
        snapshots: [{ id: 'a'.repeat(64), kind: 'files' }],
        manifest: { projects: [PROJECT], volumes: [{ name: 'as-wiki_data', mountpoint: '/backup/data', ...volume }] },
      } as never,
    );

    expect(host.run(buildRestoreScript(input), RUN).code).toBe(0);

    return readFileSync(join(host.root, 'created'), 'utf-8').trim().split('\n');
  };

  it('creates a missing volume with the labels of the backup, not with others', () => {
    const labels = { ...COMPOSE, ...OWNER, 'com.docker.compose.config-hash': 'x' };

    expect(created({ labels }, file())).toEqual([...args({ ...COMPOSE, ...OWNER }), 'as-wiki_data']);
  });

  it('adds nothing to a volume that had no labels in the backup', () => {
    expect(created({ labels: {} }, file())).toEqual(['as-wiki_data']);
  });

  it.each([
    ['the store', file(), { ...COMPOSE, ...OWNER }],
    ['the customer', 'services: {}\nvolumes:\n  "data": {}\n', COMPOSE],
    ['two owners', file(undefined, 'other'), COMPOSE],
    ['nobody: external', file('  data:\n    external: true\n    labels:\n'), {}],
    ['nobody: inline external', 'volumes:\n  data: { external: true }\n', {}],
    ['nobody: declared elsewhere', 'services:\n  data: {}\nvolumes:\n  other:\n    data:\n', {}],
    ['nobody: no file', undefined, {}],
  ])('derives the labels for an older backup: %s', (_name, compose, labels) => {
    expect(created({}, compose)).toEqual([...args(labels as Record<string, string>), 'as-wiki_data']);
  });
});
