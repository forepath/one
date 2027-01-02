import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_EXIT_CODES } from '../../constants/backup-model.constants';
import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import { createSwarmRuns, dump, plain, RUN, task, VOLUME, warningsOf } from '../../testing/backup-swarm.testing';
import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { parseBackupHostResult } from '../backup-parse.utils';

import { buildBackupRecoverScript, buildBackupStatusScript } from './backup-host-script.utils';
import { buildRestoreScript } from './backup-restore-script.utils';

describe('restore of a volume or files on a server with swarm tasks', () => {
  let host: BackupFakeHost;
  const { restore } = createSwarmRuns(() => host);

  afterEach(() => host.remove());

  const refused = { code: 37 };

  it('refuses a volume that a running task uses before anything is stopped or written', () => {
    host = new BackupFakeHost([task(), plain()], ['shop_db']);
    const done = restore();

    expect(BACKUP_EXIT_CODES[37]).toBe('swarm_task_running');
    expect(done).toMatchObject({ ...refused, actions: [] });
    expect(warningsOf(done.result)).toEqual(['swarm_task_running:shop_db']);
  });

  it('goes on when the task is not running any more', () => {
    host = new BackupFakeHost([task({ running: false }), plain()], ['shop_db']);
    expect(restore()).toMatchObject({
      code: 0,
      actions: ['stop old-db-1', 'write /data/volumes/shop_db/_data', 'start old-db-1'],
    });
  });

  it('looks again right before writing and puts stopped containers back', () => {
    host = new BackupFakeHost([task({ running: false }), plain()], ['shop_db']);
    // The swarm starts the task as soon as the other container is stopped.
    host.write(
      'on-ps',
      '#!/bin/bash\n! grep -q "^stop" "$FAKE/actions" || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n',
      0o755,
    );

    expect(restore()).toMatchObject({ ...refused, actions: ['stop old-db-1', 'start old-db-1'] });
  });

  it('starts the containers of a project again when nothing was changed yet', () => {
    host = new BackupFakeHost([task({ running: false }), plain()], ['shop_db']);
    host.write(
      'on-ps',
      '#!/bin/bash\n! grep -q "^stop" "$FAKE/actions" || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n',
      0o755,
    );
    const projects = [
      { name: 'old', directory: host.local('@/srv/old'), configFiles: [], volumes: ['shop_db'], binds: [] },
    ];

    expect(restore({ scope: 'projects', projects })).toMatchObject({
      ...refused,
      actions: ['stop old-db-1', 'start old-db-1'],
    });
  });

  describe('a project', () => {
    const project = () => ({
      name: 'old',
      directory: host.local('@/srv/old'),
      configFiles: [],
      volumes: ['new'],
      binds: [],
    });
    const input = (): Partial<RestoreScriptInput> => ({ scope: 'projects', projects: [project()], volumes: [] });

    it('is restored with a volume that is not there yet, whatever else runs on the server', () => {
      host = new BackupFakeHost([task()], ['shop_db']);

      expect(restore({ ...input(), volumes: [{ name: 'new', mountpoint: '/x/new' }] })).toMatchObject({
        code: 0,
        actions: ['write /data/volumes/new/_data', 'write /srv/old', 'compose up --no-start', 'compose up -d'],
      });
    });

    it('gets new containers when an old one does not fit the restored files', () => {
      const error =
        'error mounting "/srv/old/app.conf" to rootfs at "/c": not a directory: Are you trying to mount a directory onto a file (or vice-versa)?';
      const service = (id: string, name: string, extra: object) =>
        plain({
          id,
          name: `old-${name}-1`,
          mounts: [],
          labels: { 'com.docker.compose.project': 'old', 'com.docker.compose.service': name },
          ...extra,
        });

      host = new BackupFakeHost([service('c1', 'db', {}), service('c2', 'web', { error })]);
      host.write('compose-error', `${error}\n`);
      host.write('wrong-mount', 'web');
      const done = restore(input());

      // Only that one: the others would lose what they wrote outside their volumes.
      expect(done.actions.filter((action) => action.startsWith('compose'))).toEqual([
        'compose up --no-start',
        'compose up -d',
        'compose up -d --force-recreate --no-deps web',
        'compose up -d',
      ]);
      expect(warningsOf(done.result)).toEqual([]);
      // Asked for once, not without end.
      host.write('compose-error', `${error}\n`);
      host.write('wrong-mount', 'none');
      const again = restore(input());

      expect(again.actions.filter((action) => action.includes('--force-recreate'))).toHaveLength(1);
      expect(warningsOf(again.result)).toEqual(['project_not_started:old']);
    });

    it('keeps its containers when it does not start for any other reason', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      host.write('compose-error', 'Bind for 0.0.0.0:80 failed: port is already allocated\n');
      const done = restore(input());

      expect(done.actions.filter((action) => action.startsWith('compose'))).toEqual([
        'compose up --no-start',
        'compose up -d',
      ]);
      expect(warningsOf(done.result)).toEqual(['project_not_started:old']);
      expect(done.output).toContain('port is already allocated');
      expect(done.output).toContain('docker compose -p old start');
    });

    it('gets the network of the store on a server that does not have it yet', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      host.write('missing-network', 'decabill-ingress');
      const done = restore(input());

      expect(done.actions.slice(-4)).toEqual([
        'compose up --no-start',
        'network --label com.docker.compose.project=as-ingress --label com.docker.compose.network=ingress decabill-ingress',
        'compose up --no-start',
        'compose up -d',
      ]);
      expect(warningsOf(done.result)).toEqual([]);
    });

    it('keeps its exports when it cannot be created', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      host.write('missing-network', 'office');
      const file = 'old-db-1.postgres';
      const done = restore({ ...input(), dumps: [{ ...dump, file, container: 'old-db-1', project: 'old' }] });

      expect(done.actions.filter((action) => /^(compose|network|import)/.test(action))).toEqual([
        'compose up --no-start',
      ]);
      expect(warningsOf(done.result)).toEqual(['project_not_started:old']);
      expect(existsSync(join(host.root, 'var/lib/decabill/backup-manager/exports', file))).toBe(true);
    });

    it('never stays stopped without a word', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      host.write('restore-fails', '');
      const done = restore(input());

      expect(done).toMatchObject({ code: 36, actions: ['stop old-db-1', 'write /srv/old'] });
      expect(warningsOf(done.result)).toEqual(['project_stopped:old']);
    });

    it('goes on when the restore is stopped before it wrote anything', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      const script = (build: RestoreScriptInput) =>
        buildRestoreScript(build).replace(/^lock_touched undo_stops$/m, () => 'kill -TERM $$; sleep 1');

      expect(restore(input(), script)).toMatchObject({ code: 143, actions: ['stop old-db-1', 'start old-db-1'] });
      // Killed at once: what is noted is started by the next look at this run.
      const killed = restore(input(), (build) => script(build).replace('kill -TERM', 'kill -KILL'));

      expect(killed.actions).toEqual(['stop old-db-1']);
      expect(host.run(buildBackupRecoverScript(RUN), RUN).actions).toEqual(['start old-db-1']);
    });

    it('is named when the restore is killed after the first write', () => {
      host = new BackupFakeHost([plain({ mounts: [] })]);
      const killed = restore(input(), (build) =>
        buildRestoreScript(build).replace('  log "Starting the project $p"', () => '  kill -KILL $$; sleep 1'),
      );
      const left = () => parseBackupHostResult(host.run(buildBackupStatusScript(RUN), RUN).output, RUN)?.left;

      expect(killed.actions).toEqual(['stop old-db-1', 'write /srv/old']);
      expect(left()).toEqual(['project_stopped:old']);

      expect(restore(input())).toMatchObject({ code: 0 });
      expect(left()).toEqual([]);
    });
  });

  it.each([
    ['a file in the volume', VOLUME, '/data/volumes/shop_db/_data/PG_VERSION', 37],
    ['a folder above the volume', VOLUME, '/data/volumes/shop_db', 37],
    ['another volume with a similar name', VOLUME, '/data/volumes/shop_db2/_data', 0],
    ['a folder the task writes to', 'bind|true||@/srv/app|/app', '/srv/app/config.yml', 37],
    ['a folder the task only reads', 'bind|false||@/srv/app|/app', '/srv/app/config.yml', 0],
    ['a tool that mounts the whole server', 'bind|true||/|/host', '/srv/app', 0],
    ['a tool that mounts all volumes', 'bind|true||@/data/volumes|/volumes', '/data/volumes/other/_data', 0],
    ['a volume that stands for a folder', 'volume|true|linked|@/data/volumes/linked/_data|/x', '/srv/linked/a', 37],
  ])('files: %s', (_name, mount, path, code) => {
    host = new BackupFakeHost([task({ mounts: [mount] })], ['shop_db', 'linked']);
    host.write('device-linked', host.local('@/srv/linked\n'));

    const done = restore({ scope: 'files', paths: [host.local(`@${path}`)] });

    expect(done.code).toBe(code);
    expect(done.actions).toHaveLength(code === 0 ? 1 : 0);
  });

  it('files: compares the folder they really go to', () => {
    host = new BackupFakeHost([task()], ['shop_db']);

    const paths = [host.local('@/data/volumes/shop_db/_data')];

    expect(restore({ scope: 'files', paths, folder: host.local('@/restored') }).code).toBe(0);
    expect(restore({ scope: 'files', paths: ['/x'], folder: paths[0] })).toMatchObject(refused);
  });
});
