import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_EXIT_CODES } from '../constants/backup-manager.constants';

import { BackupFakeHost, type FakeContainer } from './__fixtures__/backup-fake-host';
import { buildBackupRecoverScript, buildBackupStatusScript } from './backup-host-script.utils';
import { parseBackupHostResult } from './backup-parse.utils';
import { isSystemPath } from './backup-path.utils';
import { restoreScriptInput } from './backup-restore-input.utils';
import {
  buildRestoreFinishScript,
  buildRestoreScript,
  RESTORE_PROTECTED_ETC,
  type RestoreScriptInput,
} from './backup-restore-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';
import {
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
} from './backup-shell.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'a'.repeat(64);
const VOLUME = 'volume|true|shop_db|@/data/volumes/shop_db/_data|/var/lib/postgresql/data';
const task = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'task1',
  name: 'shop_db.1.abc',
  top: 'postgres',
  labels: { 'com.docker.swarm.task.id': 'abc', 'com.docker.swarm.service.name': 'shop_db' },
  mounts: [VOLUME],
  ...extra,
});
const plain = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'plain1',
  name: 'old-db-1',
  top: 'postgres',
  labels: { 'com.docker.compose.project': 'old', 'com.docker.compose.project.working_dir': '@/srv/old' },
  mounts: [VOLUME],
  ...extra,
});
/** Last line of an export, as the imports of the fake host show it. */
const COMPLETE = '-- PostgreSQL database cluster dump complete ';
const dump = {
  snapshotId: SNAP,
  file: 'shop_db.1.abc.postgres',
  engine: 'postgres' as const,
  container: 'shop_db.1.abc',
  project: null,
};

describe('backups on servers with swarm tasks', () => {
  let host: BackupFakeHost;

  afterEach(() => host.remove());

  const backupScript = (stopContainers: boolean, pauseSeconds: number | null = null) =>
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
  const backup = (stopContainers = true) => host.run(backupScript(stopContainers), RUN);
  const restoreInput: RestoreScriptInput = {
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
  const restore = (extra: Partial<RestoreScriptInput> = {}, build = buildRestoreScript) =>
    host.run(build({ ...restoreInput, ...extra }), RUN);
  const warnings = (result: string) => parseBackupHostResult(result, RUN).warnings;

  describe('backup', () => {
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
      expect(warnings(backup(false).result)).toEqual([]);
    });

    it('says so when the login of an earlier restore could not be removed', () => {
      host = new BackupFakeHost([task()], ['shop_db']);
      host.write('clean-code', '4');

      expect(warnings(backup(false).result)).toEqual(['restore_login_left:shop_db.1.abc']);
    });
  });

  describe('restore of a volume or files', () => {
    const refused = { code: 37 };

    it('refuses a volume that a running task uses before anything is stopped or written', () => {
      host = new BackupFakeHost([task(), plain()], ['shop_db']);
      const done = restore();

      expect(BACKUP_EXIT_CODES[37]).toBe('swarm_task_running');
      expect(done).toMatchObject({ ...refused, actions: [] });
      expect(warnings(done.result)).toEqual(['swarm_task_running:shop_db']);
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
        expect(warnings(done.result)).toEqual([]);
        // Asked for once, not without end.
        host.write('compose-error', `${error}\n`);
        host.write('wrong-mount', 'none');
        const again = restore(input());

        expect(again.actions.filter((action) => action.includes('--force-recreate'))).toHaveLength(1);
        expect(warnings(again.result)).toEqual(['project_not_started:old']);
      });

      it('keeps its containers when it does not start for any other reason', () => {
        host = new BackupFakeHost([plain({ mounts: [] })]);
        host.write('compose-error', 'Bind for 0.0.0.0:80 failed: port is already allocated\n');
        const done = restore(input());

        expect(done.actions.filter((action) => action.startsWith('compose'))).toEqual([
          'compose up --no-start',
          'compose up -d',
        ]);
        expect(warnings(done.result)).toEqual(['project_not_started:old']);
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
        expect(warnings(done.result)).toEqual([]);
      });

      it('keeps its exports when it cannot be created', () => {
        host = new BackupFakeHost([plain({ mounts: [] })]);
        host.write('missing-network', 'office');
        const file = 'old-db-1.postgres';
        const done = restore({ ...input(), dumps: [{ ...dump, file, container: 'old-db-1', project: 'old' }] });

        expect(done.actions.filter((action) => /^(compose|network|import)/.test(action))).toEqual([
          'compose up --no-start',
        ]);
        expect(warnings(done.result)).toEqual(['project_not_started:old']);
        expect(existsSync(join(host.root, 'var/lib/decabill/backup-manager/exports', file))).toBe(true);
      });

      it('never stays stopped without a word', () => {
        host = new BackupFakeHost([plain({ mounts: [] })]);
        host.write('restore-fails', '');
        const done = restore(input());

        expect(done).toMatchObject({ code: 36, actions: ['stop old-db-1', 'write /srv/old'] });
        expect(warnings(done.result)).toEqual(['project_stopped:old']);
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

  describe('import of a database export', () => {
    const swarmDump = { ...dump, service: 'shop_db', volume: 'shop_db' };
    /** The swarm runs the task again when the import looks for it. */
    const startAfterWrite = () =>
      host.write(
        'on-ps',
        '#!/bin/bash\n[[ "$1" != *volume=shop_db* ]] || ! grep -q "^write" "$FAKE/actions" || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task9"\n',
        0o755,
      );

    it('keeps the export and says why when no task of the service runs here', () => {
      host = new BackupFakeHost([task({ running: false })], ['shop_db']);
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(warnings(done.result)).toEqual(['swarm_service_not_running:shop_db']);
      expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
    });

    it('imports into the task that runs now, without stopping it', () => {
      host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
      startAfterWrite();
      const done = restore({ dumps: [swarmDump] });

      expect(done.actions).toEqual([
        'write /data/volumes/shop_db/_data',
        // Something else opens the database again if this script is killed.
        'watch',
        // Nobody else gets in from before the copy of the earlier data until the import is over.
        'close',
        'lock',
        // Over the rules in the data folder, only in the container.
        'cover /hba',
        'seal',
        // Only the databases named before the roles, never a line of data. A template could not be removed.
        `clear UPDATE pg_catalog.pg_database SET datistemplate = false WHERE datname = 'shop'; DROP DATABASE IF EXISTS shop; DROP DATABASE IF EXISTS postgres; CREATE DATABASE postgres TEMPLATE template0; `,
        expect.stringMatching(/^import shop_db\.1\.new: DROP DATABASE IF EXISTS shop; /),
        'uncover /hba',
        'unlock /hba /pgdata',
        'open',
      ]);
      expect(warnings(done.result)).toEqual([]);
      expect(host.exports()).toEqual([]);
    });

    it('keeps the export and the earlier data when the import fails', () => {
      host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
      startAfterWrite();
      host.write('import-error', 'ERROR:  database "shop" is being accessed by other users\n');

      expect(warnings(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_failed:shop_db']);
      // The earlier data is in the database again.
      expect(host.exports()).toEqual(['put-back-shop_db.1.abc.postgres', 'shop_db.1.abc.postgres']);
    });

    it('imports nothing while others could still write to the database', () => {
      host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
      startAfterWrite();
      host.write('no-firewall', '');
      const done = restore({ dumps: [swarmDump] });

      expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions.filter((action) => action.startsWith('import'))).toEqual([]);
      expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
    });

    const again = () => {
      host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
      startAfterWrite();
    };

    it('puts the earlier data back before it opens the database after a failed import', () => {
      again();
      host.write('import-error', 'ERROR:  relation "a" already exists\n');
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(done.actions.filter((action) => !/^(clear|watch|write)/.test(action))).toEqual([
        'close',
        'lock',
        'cover /hba',
        'seal',
        expect.stringMatching(/^import shop_db\.1\.new: DROP/),
        `import shop_db.1.new: data of shop_db.1.new ${COMPLETE}`,
        'uncover /hba',
        'unlock /hba /pgdata',
        'open',
      ]);
    });

    it('imports no line of data while an old database is still there', () => {
      again();
      host.write('clear-error', 'ERROR:  database "shop" is being accessed by other users\n');
      const done = restore({ dumps: [swarmDump] });

      expect(done.actions.filter((action) => action.startsWith('import'))).toEqual([]);
      expect(done).toMatchObject({ code: 41 });
    });

    it('keeps the database closed when neither import works', () => {
      again();
      host.write('import-error', 'ERROR:  a\n');
      host.write('again-error', 'ERROR:  b\n');
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(41);
      expect(done.actions).not.toContain('open');
      expect(warnings(done.result)).toEqual(['swarm_database_closed:shop_db']);
      expect(host.exports()).toEqual(['before-restore-shop_db.1.abc.postgres', 'shop_db.1.abc.postgres']);
      // Nothing for the watcher to open.
      expect(existsSync(join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.closed`))).toBe(false);
    });

    describe('a database container that was broken into', () => {
      /** Would create the file "owned" as root on the server. */
      const attack = () => `a[$(touch ${host.root}/owned)]`;
      const owned = () => existsSync(join(host.root, 'owned'));
      const undo = () => host.run(`bash "${host.root}/undo/x.undo"`, RUN);
      /** The script that runs when a restore is killed, taken while the database is closed. */
      const keepUndo = () => {
        host.write(
          'on-dump',
          `#!/bin/bash\nmkdir -p "$FAKE/undo"; cp "$FAKE"/var/lib/decabill/backup-manager/runs/${RUN}.undo "$FAKE/undo/x.undo"; cp "$FAKE"/var/lib/decabill/backup-manager/runs/${RUN}.closed "$FAKE/undo/x.closed"; bash "$FAKE/undo/x.undo"\n`,
          0o755,
        );
      };

      it.each([
        ['another line', (bad: string) => `/hba /pgdata\ntask9 ${bad} /hba /pgdata\n`],
        ['a command as a path', (bad: string) => `/${bad} /pgdata\n`],
        ['options', () => '--types=x /pgdata\n'],
        ['a third path', () => '/hba /pgdata /etc\n'],
        ['nothing', () => '\n'],
      ])('closes nothing when it answers with %s', (_name, output) => {
        again();
        keepUndo();
        host.write('close-output', output(attack()));
        const done = restore({ dumps: [swarmDump] });

        expect(owned()).toBe(false);
        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
        expect(done.actions.filter((action) => /^(cover|import|clear)/.test(action))).toEqual([]);
        expect(done.actions.at(-1)).toBe('open');
      });

      it('runs nothing of a list with other content, and still opens the database', () => {
        again();
        keepUndo();
        restore({ dumps: [swarmDump] });
        const bad = attack().replace(/ /g, '${IFS}');

        host.write(
          'undo/x.closed',
          [
            `task9 ${bad} lock /hba /pgdata`,
            `task9 OPEN_${bad}`,
            `task9 postgres ${bad} ${bad} ${bad}`,
            `${bad} mysql ${bad} ${bad}`,
            `task9 postgres decabill-pg-hba-${RUN}-1 /hba /pgdata`,
            '',
          ].join('\n'),
        );
        const { actions } = undo();

        expect(owned()).toBe(false);
        expect(actions).toEqual(['unlock /hba /pgdata', 'open']);
      });

      it('never puts a variable name together from a value', () => {
        again();

        for (const script of [
          buildRestoreScript({ ...restoreInput, scope: 'volumes' }),
          buildRestoreScript({ ...restoreInput, scope: 'server' }),
          buildRestoreScript({ ...restoreInput, scope: 'files' }),
          buildRestoreFinishScript(restoreInput),
          backupScript(true),
          backupScript(false, 30),
        ]) {
          expect(/\$\{!|(?<!-)\beval\b|printf -v|\[\[ -v/.exec(script)?.[0]).toBeUndefined();
        }
      });
    });

    describe('a lock that ends with the container', () => {
      const replaced = `#!/bin/bash
sed 's/^name=.*/name=shop_db.1.next/' "$FAKE/docker/c/task9" > "$FAKE/docker/c/task10"; rm -f "$FAKE/docker/c/task9" "$FAKE/mounts"
`;

      it('never writes to the login rules in the data folder', () => {
        expect(CONTAINER_CLOSE_COMMANDS.postgres).not.toMatch(/> "\$H"|\$H\.decabill/);
        expect(CONTAINER_OPEN_COMMANDS.postgres).not.toMatch(/\.decabill"/);
      });

      it('is taken back from a server that shares the volume', () => {
        again();
        host.write(
          'server-mounts',
          `/decabill-pg-hba-${RUN}-1 /data/pg_hba.conf\n/decabill-pg-hba-${RUN}-1 /srv/a\\x20b/pg_hba.conf\n`,
        );
        const done = restore({ dumps: [swarmDump] });

        // At every place, one by one.
        expect(done.actions).toEqual(
          expect.arrayContaining(['umount /data/pg_hba.conf', 'umount /srv/a b/pg_hba.conf', 'uncover /hba']),
        );
        expect(done.actions.filter((action) => action.startsWith('import'))).toEqual([]);
        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
      });

      it('leaves an open database when the task is replaced during the safety export', () => {
        again();
        host.write('on-dump', replaced, 0o755);
        const done = restore({ dumps: [swarmDump] });

        expect(done.code).toBe(0);
        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
        expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
        // What is left in the data is looked for in the task that runs now.
        expect(done.actions).toContain('clean shop_db.1.next');
        expect(existsSync(join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.closed`))).toBe(false);
      });

      it('waits for the next task to remove its login there, and says so when none comes', () => {
        again();
        host.write('on-dump', `${replaced}rm -f "$FAKE/docker/c/task10"\n`, 0o755);

        expect(warnings(restore({ dumps: [swarmDump] }).result)).toEqual([
          'restore_login_left:shop_db',
          'swarm_import_failed:shop_db',
        ]);
      });

      it('is recognised and removed when the memory of the container is a folder elsewhere', () => {
        again();
        host.write('shm', '/data/volumes/other/_data');

        expect(restore({ dumps: [swarmDump] }).actions).toEqual(expect.arrayContaining(['seal', 'uncover /hba']));
      });

      it('is opened only by a database that lets somebody in', () => {
        expect(CONTAINER_OPEN_COMMANDS.postgres).toMatch(
          /case "\$E" in \*pg_hba\.conf\*\) exit 1 ;; esac; pg_isready -q \|\| exit 1;.*exit 3$/,
        );
        expect(CONTAINER_OPEN_COMMANDS.mysql).toMatch(/-e "SELECT 1" > \/dev\/null \|\| exit 1; case/);
      });

      it('puts nothing back into the next task when that one cannot be closed', () => {
        again();
        host.write('on-import', `${replaced}rm -f "$FAKE/on-import"; touch "$FAKE/no-firewall"\n`, 0o755);
        const done = restore({ dumps: [swarmDump] });

        expect(done.code).toBe(41);
        expect(done.actions.filter((action) => action.startsWith('import'))).toHaveLength(1);
        expect(host.exports()).toEqual(['before-restore-shop_db.1.abc.postgres', 'shop_db.1.abc.postgres']);
      });

      it('says nothing about a login when closing did not even begin', () => {
        again();
        host.write('not-ready', '');

        expect(warnings(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_failed:shop_db']);
      });

      it('does not hide that the database could not be opened', () => {
        again();
        host.write('on-dump', '#!/bin/bash\nexit 0\n', 0o755);
        host.write('dump', '');
        host.write('open-code', '1');
        const done = restore({ dumps: [swarmDump] });

        expect(done.code).toBe(41);
        expect(warnings(done.result)).toEqual(['swarm_database_closed:shop_db']);
      });

      it('puts the earlier data back in the task that took over in the middle of an import', () => {
        again();
        host.write('on-import', `${replaced}rm -f "$FAKE/on-import"\n`, 0o755);
        const done = restore({ dumps: [swarmDump] });

        expect(done.code).toBe(0);
        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
        expect(done.actions).toContain(`import shop_db.1.next: data of shop_db.1.new ${COMPLETE}`);
        expect(done.actions.at(-1)).toBe('open');
      });

      it('imports nothing while the health check cannot log in', () => {
        again();
        host.write('health', 'CMD-SHELL\x1fcheck-login\x1f\n');
        expect(warnings(restore({ dumps: [swarmDump] }).result)).toEqual([]);

        host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
        host.write('check-fails', '');
        const done = restore({ dumps: [swarmDump] });

        expect(done.code).toBe(0);
        expect(warnings(done.result)).toEqual(['swarm_import_health_check:shop_db']);
        expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
        expect(done.actions.at(-1)).toBe('open');
        expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
      });

      it('names the health check also when the swarm replaced the task because of it', () => {
        again();
        const ended = 'echo 1 > "$FAKE/streak"; sed -i "s/^running=.*/running=false/" "$FAKE/docker/c/task9"; rm -f';

        host.write('on-dump', replaced.replace('rm -f "$FAKE/docker/c/task9"', ended), 0o755);

        expect(warnings(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_health_check:shop_db']);
      });
    });

    it('never imports the login of an earlier restore', () => {
      again();
      host.write(
        'export',
        "DROP ROLE IF EXISTS decabill_restore;\nCREATE ROLE decabill_restore;\nALTER ROLE decabill_restore WITH PASSWORD 'x';\nCREATE ROLE app;\n-- PostgreSQL database dump\nCREATE ROLE decabill_restore;\n-- PostgreSQL database cluster dump complete\n",
      );
      const done = restore({ dumps: [swarmDump] });

      // Text in the data stays as it is.
      expect(done.actions).toContain(
        'import shop_db.1.new: CREATE ROLE app; -- PostgreSQL database dump CREATE ROLE decabill_restore; -- PostgreSQL database cluster dump complete ',
      );
    });

    it.each([
      ['3', 'swarm_password_changed'],
      ['4', 'restore_login_left'],
    ])('reports an import that worked although not everything could be put back (%s)', (code, warning) => {
      again();
      host.write('open-code', code);
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(warnings(done.result)).toEqual([`${warning}:shop_db`]);
    });

    it('removes its PostgreSQL login also when the password of the container does not work any more', () => {
      expect(CONTAINER_OPEN_COMMANDS.postgres).toMatch(
        /PGPASSWORD="\$DECABILL_KEY"; .*'SET SESSION AUTHORIZATION :"u";' 'DROP ROLE decabill_restore;'/,
      );
    });

    it('keeps an administrator over a MySQL import that changes the password', () => {
      expect(CONTAINER_TASK_IMPORT_COMMANDS.mysql).toMatch(/cat; .*FLUSH PRIVILEGES;.*CREATE USER 'decabill_restore'/);
      expect(CONTAINER_OPEN_COMMANDS.mysql).toContain('U=decabill_restore');
      // MariaDB skips comments for MySQL 5.7 and later: the login would stay, and the next import fails on it.
      expect(CONTAINER_OPEN_COMMANDS.mysql).toContain('/*!50700 DROP USER IF EXISTS');
      expect(CONTAINER_OPEN_COMMANDS.mysql).toContain('/*M!100103 DROP USER IF EXISTS');
    });

    it('imports nothing from an export that was cut off', () => {
      again();
      host.write('export', '-- PostgreSQL database cluster dump\nDROP DATABASE IF EXISTS shop;\nCREATE ROLE app;\n');
      const cut = restore({ dumps: [swarmDump] });

      expect(warnings(cut.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(cut.actions).toEqual(['write /data/volumes/shop_db/_data']);

      // Nor when the copy of the earlier data is not complete: it would be all that is left.
      host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
      host.write('export', '-- PostgreSQL database cluster dump\n-- PostgreSQL database cluster dump complete\n');
      host.write('dump', '-- PostgreSQL database cluster dump\n');
      const done = restore({ dumps: [swarmDump] });

      expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
    });

    it('keeps the files of a container without a swarm when the export was cut off', () => {
      host = new BackupFakeHost([plain({ mounts: [] })], ['shop_db']);
      host.write('export', '-- PostgreSQL database cluster dump\n');
      const done = restore({ dumps: [{ ...dump, container: 'old-db-1' }] });

      expect(done.actions).toEqual(['write /data/volumes/shop_db/_data']);
      expect(warnings(done.result)).toEqual(['import_failed:old-db-1']);
    });

    describe('the copy of the earlier data', () => {
      const old = 'before-restore-20261230T010203Z-22222222-shop_db.1.abc.postgres';
      const folder = 'var/lib/decabill/backup-manager/exports';

      it.each([
        ['fails before it wrote anything', () => host.write('on-dump', '#!/bin/bash\nexec false\n', 0o755)],
        ['works', () => undefined],
        ['ends closed', () => (host.write('import-error', 'ERROR:  a\n'), host.write('again-error', 'ERROR:  b\n'))],
      ])('of an earlier restore stays when the next one %s', (_name, prepare) => {
        again();
        spawnSync('mkdir', ['-p', join(host.root, folder)]);
        host.write(`${folder}/${old}`, 'all that is left');
        host.write(`${folder}/before-restore-shop_db.1.abc.postgres`, 'all that is left');
        // Of a run that was killed: never complete.
        host.write(`${folder}/${old}.part`, 'half');
        prepare();
        restore({ dumps: [swarmDump] });

        expect(readFileSync(join(host.root, folder, old), 'utf-8')).toBe('all that is left');
        expect(readFileSync(join(host.root, folder, 'before-restore-shop_db.1.abc.postgres'), 'utf-8')).toBe(
          'all that is left',
        );
        expect(host.exports().filter((name) => name.endsWith('.part'))).toEqual([]);
      });
    });

    it('removes only old copies whose data is in the database again', () => {
      const folder = 'var/lib/decabill/backup-manager/exports';
      const names = ['put-back', 'before-restore'].flatMap((kind) => [
        `${kind}-20261201T010203Z-22222222-old`,
        `${kind}-20261230T010203Z-22222222-new`,
      ]);

      again();
      spawnSync('mkdir', ['-p', join(host.root, folder)]);
      names.forEach((name) => host.write(`${folder}/${name}`, 'x'));
      names
        .filter((name) => name.endsWith('old'))
        .forEach((name) => utimesSync(join(host.root, folder, name), 1_700_000_000, 1_700_000_000));

      for (const run of [() => restore({ dumps: [swarmDump] }), () => backup(false)]) {
        run();
        expect(host.exports()).toEqual(['before-restore-new', 'before-restore-old', 'put-back-new']);
        host.write(`${folder}/${names[0]}`, 'x');
        utimesSync(join(host.root, folder, names[0]), 1_700_000_000, 1_700_000_000);
      }
    });

    describe('a container that sends without end', () => {
      /** This much is left above the reserve of 1 GiB. */
      const free = (bytes: number) => host.write('df', `100000000000 ${1024 ** 3 + bytes}\n`);

      it('cannot fill the disk with its export', () => {
        again();
        free(200);
        host.write('dump', `${'x'.repeat(5000)}\n-- PostgreSQL database cluster dump complete\n`);
        const done = restore({ dumps: [swarmDump] });

        expect(warnings(done.result)).toEqual(['swarm_import_no_space:shop_db']);
        expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
        expect(done.actions.at(-1)).toBe('open');
        expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
      });

      it('is not even closed without room for the copy, and a larger export of the backup is refused', () => {
        again();
        free(10);
        expect(restore({ dumps: [swarmDump] })).toMatchObject({ code: 32, actions: [] });
        expect(BACKUP_EXIT_CODES[32]).toBe('no_space');
      });

      it('cannot fill the memory with its messages, and what is left out counts as an error', () => {
        again();
        host.write(
          'on-import',
          `#!/bin/bash\nwc -c < "$(ls "$FAKE"/run/decabill-backup/*/close)" >> "$FAKE/sizes"; rm "$FAKE/on-import"; head -c 3000000 /dev/zero | tr '\\0' x >&2\n`,
          0o755,
        );
        host.write('on-dump', `#!/bin/bash\nhead -c 3000000 /dev/zero | tr '\\0' x >&2\n`, 0o755);
        const done = restore({ dumps: [swarmDump] });

        expect(Number(readFileSync(join(host.root, 'sizes'), 'utf-8'))).toBeLessThan(1_100_000);
        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
      });
    });

    it('imports no second export when the task is replaced during the first', () => {
      again();
      host.write(
        'on-import',
        `#!/bin/bash
sed 's/^name=.*/name=shop_db.1.next/' "$FAKE/docker/c/task9" > "$FAKE/docker/c/task10"; rm -f "$FAKE/docker/c/task9" "$FAKE/mounts" "$FAKE/on-import"
`,
        0o755,
      );
      const done = restore({ dumps: [swarmDump, { ...swarmDump, container: 'shop_db.2.def', file: 'second' }] });

      expect(done.actions.filter((action) => action.startsWith('import'))).toEqual([
        expect.stringMatching(/^import shop_db\.1\.new: DROP/),
        `import shop_db.1.next: data of shop_db.1.new ${COMPLETE}`,
      ]);
      expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db', 'swarm_service_not_running:shop_db']);
    });

    describe('MySQL and MariaDB', () => {
      const mysqlDump = { ...swarmDump, engine: 'mysql' as const };
      const noted = () => readFileSync(join(host.root, 'noted'), 'utf-8').trim();

      it('notes whether they were read-only before it is changed', () => {
        again();
        host.write('read-only', '0\n');
        const done = restore({ dumps: [mysqlDump] });

        // What the watcher finds when the restore is killed at that moment.
        expect(noted()).toMatch(/^task9 mysql decabill-pg-hba-[-a-f0-9]+ 0$/);
        expect(done.actions).toContain('unlock 0');
        expect(warnings(done.result)).toEqual([]);
      });

      it('remember it in the next restore when an earlier one left them closed', () => {
        again();
        host.write('read-only', '0\n');
        host.write('import-error', 'ERROR: a\n');
        host.write('again-error', 'ERROR: b\n');
        expect(restore({ dumps: [mysqlDump] }).code).toBe(41);
        expect(readFileSync(join(host.root, 'read-only'), 'utf-8')).toBe('1\n');

        for (const name of ['import-error', 'again-error', 'noted']) rmSync(join(host.root, name));

        host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
        expect(restore({ dumps: [mysqlDump] }).actions).toContain('unlock 0');
        expect(readFileSync(join(host.root, 'read-only'), 'utf-8')).toBe('0\n');
      });

      it('are open only when they really take data again', () => {
        host = new BackupFakeHost();
        // A client whose settings do not stick: the closing command, cut off before, sets them again.
        host.write(
          'bin/mariadb',
          '#!/bin/bash\ncase "$*" in *"SELECT @@GLOBAL.read_only"*) cat "$FAKE/read-only" ;; esac\n',
          0o755,
        );
        const open = () =>
          spawnSync('sh', ['-c', CONTAINER_OPEN_COMMANDS.mysql, 'sh', '0'], {
            env: { FAKE: host.root, PATH: `${host.root}/bin:${process.env['PATH']}` },
          }).status;

        host.write('read-only', '1\n');
        expect(open()).toBe(1);
        host.write('read-only', '0\n');
        expect(open()).toBe(0);
      });
    });

    it('opens what a killed restore left closed before anything else begins', () => {
      const runs = 'var/lib/decabill/backup-manager/runs';

      again();
      host.run(':', RUN);
      host.write(`${runs}/earlier.closed`, 'x');
      host.write(`${runs}/earlier.undo`, 'echo "undo $UNDO_LOCKED" >> "$FAKE/actions"; rm "${0%.undo}.closed"\n');

      expect(restore({ dumps: [] }).actions[0]).toBe('undo 1');
      expect(restore({ dumps: [] }).actions).not.toContain('undo 1');
    });

    it('keeps what opens a closed database until it has done so', () => {
      const runs = 'var/lib/decabill/backup-manager/runs';

      again();
      host.run(':', RUN);
      host.write(`${runs}/earlier.closed`, 'x');
      // Cut off before its end, for example without memory.
      host.write(`${runs}/earlier.undo`, 'echo "undo $UNDO_LOCKED" >> "$FAKE/actions"; kill -KILL $$\n');

      expect(restore({ dumps: [] }).actions[0]).toBe('undo 1');
      expect(existsSync(join(host.root, `${runs}/earlier.undo`))).toBe(true);
      expect(restore({ dumps: [] }).actions[0]).toBe('undo 1');
    });

    describe('an export that does not arrive completely', () => {
      /** The filter in front of the import ends early the given time, for example without memory. */
      const breakFilter = (call: number) =>
        host.write(
          'bin/sed',
          `#!/bin/bash\ncase "$*" in *"DROP ROLE IF EXISTS|CREATE ROLE"*) echo x >> "$FAKE/filters"; [ "$(grep -c x "$FAKE/filters")" != ${call} ] || exit 4 ;; esac\nexec /usr/bin/sed "$@"\n`,
          0o755,
        );

      it('is not taken for a complete one in a swarm task', () => {
        again();
        // The first one belongs to the copy of the earlier data.
        breakFilter(2);
        const done = restore({ dumps: [swarmDump] });

        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
        expect(done.actions).toContain(`import shop_db.1.new: data of shop_db.1.new ${COMPLETE}`);
      });

      it('is not taken for a complete one in another container', () => {
        host = new BackupFakeHost([plain({ mounts: [] })], ['shop_db']);
        breakFilter(1);
        const done = restore({ dumps: [{ ...dump, container: 'old-db-1' }] });

        expect(warnings(done.result)).toEqual(['import_failed:old-db-1']);
        expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
      });

      it.each([
        ['an empty file', '', null],
        ['no last line', 'CREATE ROLE app;\n', null],
        ['another size than in the backup', 'CREATE ROLE app;\n-- PostgreSQL database cluster dump complete\n', 999],
      ])('is refused before anything is closed: %s', (_name, content, size) => {
        again();
        host.write('export', content);
        const done = restore({ dumps: [{ ...swarmDump, size }] });

        expect(warnings(done.result)).toEqual(['swarm_import_failed:shop_db']);
        expect(done.actions).toEqual(['write /data/volumes/shop_db/_data']);
      });

      it('is imported with the size of the backup, or without one from an older backup', () => {
        const content = 'CREATE ROLE app;\n-- PostgreSQL database cluster dump complete\n';

        for (const size of [content.length, null]) {
          again();
          host.write('export', content);
          expect(warnings(restore({ dumps: [{ ...swarmDump, size }] }).result)).toEqual([]);
          host.remove();
        }
      });
    });

    it('imports one export per database, the one of the slot that runs here first', () => {
      again();
      const done = restore({
        dumps: [{ ...swarmDump, container: 'shop_db.2.def', file: 'shop_db.2.def.postgres' }, swarmDump],
      });

      expect(done.code).toBe(0);
      expect(done.actions.filter((action) => action.startsWith('import'))).toHaveLength(1);
      expect(warnings(done.result)).toEqual(['swarm_service_not_running:shop_db']);
      expect(host.exports()).toEqual(['shop_db.2.def.postgres']);
    });

    it('marks only databases of the export as removable, whatever their names are', () => {
      again();
      host.write(
        'export',
        'DROP DATABASE IF EXISTS "it\'s ""x""";\nCREATE ROLE app;\n-- PostgreSQL database cluster dump complete\n',
      );

      expect(restore({ dumps: [swarmDump] }).actions).toContain(
        `clear UPDATE pg_catalog.pg_database SET datistemplate = false WHERE datname = 'it''s "x"'; DROP DATABASE IF EXISTS "it's ""x"""; DROP DATABASE IF EXISTS postgres; CREATE DATABASE postgres TEMPLATE template0; `,
      );
    });

    it('keeps its password out of the log of the database', () => {
      const close = CONTAINER_CLOSE_COMMANDS.postgres;

      expect(close.indexOf("SET log_statement = 'none'")).toBeGreaterThan(0);
      expect(close.indexOf("SET log_statement = 'none'")).toBeLessThan(close.indexOf('CREATE ROLE'));
      expect(close).toContain("SET log_min_error_statement = 'panic'");
    });

    it('does not drop the copy of the earlier data when nothing could be imported', () => {
      again();
      // The folder for it cannot be written to.
      host.run(':', RUN);
      host.write('var/lib/decabill/backup-manager/exports', '');
      const done = restore({ dumps: [swarmDump] });

      expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
    });

    it('ends connections before it makes MySQL read-only: a lock on tables would hold that up for ever', () => {
      const close = CONTAINER_CLOSE_COMMANDS.mysql;

      expect(close.indexOf('KILL')).toBeGreaterThan(0);
      expect(close.indexOf('KILL')).toBeLessThan(close.indexOf('lock_wait_timeout = 5; SET GLOBAL read_only = 1'));
    });

    it('never closes the network of the server', () => {
      again();
      host.write('host-network', '');
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(done.actions).toEqual(['write /data/volumes/shop_db/_data']);
      expect(warnings(done.result)).toEqual(['swarm_import_host_network:shop_db']);
      expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
    });

    it('blocks a locked volume while its database is replaced', () => {
      const id = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';

      again();
      const home = host.lock(id, 'shop_db', { 'data/a': '1', used: '' });

      host.write('on-import', `#!/bin/bash\necho "mark $(cat "${home}/blocked")" >> "$FAKE/actions"\n`, 0o755);
      const run = () => restore({ dumps: [swarmDump], volumes: [{ name: 'shop_db', mountpoint: `${home}/data`, id }] });

      expect(run().actions).toContain('mark restoring');
      expect(existsSync(join(home, 'blocked'))).toBe(false);

      host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
      host.write('import-error', 'ERROR:  a\n');
      host.write('again-error', 'ERROR:  b\n');
      expect(run().code).toBe(41);
      expect(readFileSync(join(home, 'blocked'), 'utf-8')).toBe('restoring\n');
    });

    it('treats exports of older backups as before, but never stops a task', () => {
      host = new BackupFakeHost([plain({ mounts: [] })], ['shop_db']);
      expect(warnings(restore({ dumps: [dump] }).result)).toEqual(['import_failed:shop_db.1.abc']);
      expect(restore({ dumps: [{ ...dump, container: 'old-db-1' }] }).actions).toEqual([
        'write /data/volumes/shop_db/_data',
        'stop old-db-1',
        'start old-db-1',
        expect.stringMatching(/^import old-db-1: /),
      ]);

      host.set(task({ mounts: [] }));
      const done = restore({ dumps: [dump] });

      expect(done.actions.filter((action) => /^(stop|start)/.test(action))).toEqual([]);
      expect(done.actions).toContainEqual(expect.stringMatching(/^import shop_db\.1\.abc: /));
    });

    it('chooses the exports of the selected volumes', () => {
      host = new BackupFakeHost();
      const snapshots = [
        { id: 'f', kind: 'files' as const },
        { id: '1', kind: 'dump' as const, container: 'a', file: 'a', service: 'shop_db', volume: 'shop_db', size: 7 },
        { id: '2', kind: 'dump' as const, container: 'b', file: 'b', service: 'other', volume: 'other' },
        { id: '3', kind: 'dump' as const, container: 'c', file: 'c' },
      ];
      const input = (importDatabases: boolean) =>
        restoreScriptInput(
          {
            id: RUN,
            selection: { scope: 'volumes', entries: ['shop_db'], folder: null, importDatabases, overwrite: true },
          },
          { snapshots, manifest: null },
        );

      expect(input(true).dumps).toEqual([expect.objectContaining({ snapshotId: '1', service: 'shop_db', size: 7 })]);
      expect(input(false).dumps).toEqual([]);
    });
  });

  describe('restore of an entire server', () => {
    const script = () =>
      buildRestoreScript({
        runId: RUN,
        scope: 'server',
        filesSnapshot: SNAP,
        paths: [],
        folder: null,
        projects: [],
        volumes: [],
        dumps: [],
        importDatabases: true,
        overwrite: true,
        os: { id: 'debian', version: '13', arch: 'x86_64' },
      });
    /** Only these helpers run here, never the restore itself. */
    const helper = (check: string) => {
      const helpers = /^data_root\(\)[\s\S]*?^refuse_swarm_member\(\).*$/m.exec(script())?.[0] ?? 'exit 99';

      return spawnSync(
        'bash',
        [
          '-c',
          `has_docker() { [ -z "$DOWN" ]; }; die() { exit "$1"; }\n${helpers
            .replaceAll('"$1/etc', `"$1${host.root}/etc`)
            .replaceAll('/var/lib/docker', `${host.root}/data`)}\n${check}`,
        ],
        { encoding: 'utf-8', env: { FAKE: host.root, PATH: `${host.root}/bin:${process.env['PATH']}`, DOWN: down } },
      );
    };
    let down = '';

    beforeEach(() => (down = ''));

    it.each(['active', 'pending', 'locked', 'error'])('refuses a server whose swarm state is %s', (state) => {
      host = new BackupFakeHost();
      host.write('swarm', `${state}\n`);
      expect(helper('refuse_swarm_member').status).toBe(38);
      expect(BACKUP_EXIT_CODES[38]).toBe('swarm_member');
    });

    it('recognises members while Docker does not run', () => {
      host = new BackupFakeHost();
      expect(helper('refuse_swarm_member').status).toBe(0);

      down = '1';
      expect(helper('refuse_swarm_member').status).toBe(0);
      spawnSync('mkdir', ['-p', `${host.root}/data/swarm`, `${host.root}/etc/docker`, `${host.root}/other/swarm`]);
      host.write('data/swarm/docker-state.json', '{}');
      expect(helper('refuse_swarm_member').status).toBe(38);

      host.write('etc/docker/daemon.json', `{ "log-driver": "x", "data-root" : "${host.root}/other" }`);
      expect(helper('refuse_swarm_member').status).toBe(0);
      host.write('other/swarm/docker-state.json', '{}');
      expect(helper('refuse_swarm_member').status).toBe(38);
    });

    it('checks before anything is changed and again before the services stop', () => {
      host = new BackupFakeHost();
      const text = script();
      const [first, second] = [...text.matchAll(/refuse_swarm_member(?:$|; fi$)/gm)].map((match) => match.index);

      expect(first).toBeLessThan(text.indexOf('mkdir -p "$STAGE"'));
      expect(second).toBeGreaterThan(text.indexOf('Reading /$d'));
      expect(second).toBeLessThan(text.indexOf('Stopping the services'));
    });

    it('never brings back the identity of a swarm node', () => {
      host = new BackupFakeHost();
      // Everything Decabill keeps in /etc (also the marker and guard of a swarm) stays as it is on the destination.
      expect(RESTORE_PROTECTED_ETC).toEqual(expect.arrayContaining(['decabill*', 'systemd/system/decabill*']));
      spawnSync('mkdir', ['-p', `${host.root}/etc/docker`]);

      // A system without Docker settings keeps its data in the usual place, whatever the destination uses now.
      const line = /^D="\$\(data_root "\$STAGE"\)".*$/m.exec(script())?.[0].replace(' >> "$SEC/keep"', '') ?? '';

      expect(helper(`STAGE=\n${line}`).stdout).toBe('/var/lib/docker/swarm\n');
      host.write('etc/docker/daemon.json', '{"data-root":"/srv/docker"}');
      expect(helper(`STAGE=\n${line}`).stdout).toBe('/srv/docker/swarm\n');

      for (const path of ['/etc/decabill', '/etc/decabill/swarm/id', '/var/lib/docker/swarm']) {
        expect(isSystemPath(path)).toBe(true);
      }

      expect(isSystemPath('/var/lib/docker/volumes/a')).toBe(false);
    });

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

      expect(warnings(restore({ scope: 'server' }, buildRestoreFinishScript).result)).toEqual([
        'swarm_service_not_running:shop_db',
      ]);
      expect(host.exports()).toEqual([dump.file]);
    });
  });
});
