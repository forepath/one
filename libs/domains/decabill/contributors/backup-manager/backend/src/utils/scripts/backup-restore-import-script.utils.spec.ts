import { existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
} from '../../constants/backup-container-commands.constants';
import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import {
  backupScript,
  COMPLETE,
  createSwarmRuns,
  dump,
  plain,
  restoreInput,
  RUN,
  task,
  warningsOf,
} from '../../testing/backup-swarm.testing';

import { buildRestoreFinishScript } from './backup-restore-finish-script.utils';
import { buildRestoreScript } from './backup-restore-script.utils';

describe('import of a database export', () => {
  let host: BackupFakeHost;
  const { restore } = createSwarmRuns(() => host);

  afterEach(() => host.remove());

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
    expect(warningsOf(done.result)).toEqual(['swarm_service_not_running:shop_db']);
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
    expect(warningsOf(done.result)).toEqual([]);
    expect(host.exports()).toEqual([]);
  });

  it('keeps the export and the earlier data when the import fails', () => {
    host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
    startAfterWrite();
    host.write('import-error', 'ERROR:  database "shop" is being accessed by other users\n');

    expect(warningsOf(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_failed:shop_db']);
    // The earlier data is in the database again.
    expect(host.exports()).toEqual(['put-back-shop_db.1.abc.postgres', 'shop_db.1.abc.postgres']);
  });

  it('imports nothing while others could still write to the database', () => {
    host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
    startAfterWrite();
    host.write('no-firewall', '');
    const done = restore({ dumps: [swarmDump] });

    expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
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
    expect(warningsOf(done.result)).toEqual(['swarm_database_closed:shop_db']);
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
      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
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
      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
    });

    it('leaves an open database when the task is replaced during the safety export', () => {
      again();
      host.write('on-dump', replaced, 0o755);
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
      // What is left in the data is looked for in the task that runs now.
      expect(done.actions).toContain('clean shop_db.1.next');
      expect(existsSync(join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.closed`))).toBe(false);
    });

    it('waits for the next task to remove its login there, and says so when none comes', () => {
      again();
      host.write('on-dump', `${replaced}rm -f "$FAKE/docker/c/task10"\n`, 0o755);

      expect(warningsOf(restore({ dumps: [swarmDump] }).result)).toEqual([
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

      expect(warningsOf(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_failed:shop_db']);
    });

    it('does not hide that the database could not be opened', () => {
      again();
      host.write('on-dump', '#!/bin/bash\nexit 0\n', 0o755);
      host.write('dump', '');
      host.write('open-code', '1');
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(41);
      expect(warningsOf(done.result)).toEqual(['swarm_database_closed:shop_db']);
    });

    it('puts the earlier data back in the task that took over in the middle of an import', () => {
      again();
      host.write('on-import', `${replaced}rm -f "$FAKE/on-import"\n`, 0o755);
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions).toContain(`import shop_db.1.next: data of shop_db.1.new ${COMPLETE}`);
      expect(done.actions.at(-1)).toBe('open');
    });

    it('imports nothing while the health check cannot log in', () => {
      again();
      host.write('health', 'CMD-SHELL\x1fcheck-login\x1f\n');
      expect(warningsOf(restore({ dumps: [swarmDump] }).result)).toEqual([]);

      host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
      host.write('check-fails', '');
      const done = restore({ dumps: [swarmDump] });

      expect(done.code).toBe(0);
      expect(warningsOf(done.result)).toEqual(['swarm_import_health_check:shop_db']);
      expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
      expect(done.actions.at(-1)).toBe('open');
      expect(host.exports()).toEqual(['shop_db.1.abc.postgres']);
    });

    it('names the health check also when the swarm replaced the task because of it', () => {
      again();
      const ended = 'echo 1 > "$FAKE/streak"; sed -i "s/^running=.*/running=false/" "$FAKE/docker/c/task9"; rm -f';

      host.write('on-dump', replaced.replace('rm -f "$FAKE/docker/c/task9"', ended), 0o755);

      expect(warningsOf(restore({ dumps: [swarmDump] }).result)).toEqual(['swarm_import_health_check:shop_db']);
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
    expect(warningsOf(done.result)).toEqual([`${warning}:shop_db`]);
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

    expect(warningsOf(cut.result)).toEqual(['swarm_import_failed:shop_db']);
    expect(cut.actions).toEqual(['write /data/volumes/shop_db/_data']);

    // Nor when the copy of the earlier data is not complete: it would be all that is left.
    host.set(task({ id: 'task9', name: 'shop_db.1.new', running: false }));
    host.write('export', '-- PostgreSQL database cluster dump\n-- PostgreSQL database cluster dump complete\n');
    host.write('dump', '-- PostgreSQL database cluster dump\n');
    const done = restore({ dumps: [swarmDump] });

    expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
    expect(done.actions.filter((action) => /^(import|clear)/.test(action))).toEqual([]);
  });

  it('keeps the files of a container without a swarm when the export was cut off', () => {
    host = new BackupFakeHost([plain({ mounts: [] })], ['shop_db']);
    host.write('export', '-- PostgreSQL database cluster dump\n');
    const done = restore({ dumps: [{ ...dump, container: 'old-db-1' }] });

    expect(done.actions).toEqual(['write /data/volumes/shop_db/_data']);
    expect(warningsOf(done.result)).toEqual(['import_failed:old-db-1']);
  });
});
