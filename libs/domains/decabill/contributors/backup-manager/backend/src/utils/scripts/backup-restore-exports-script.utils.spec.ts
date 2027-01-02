import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';

import { CONTAINER_CLOSE_COMMANDS, CONTAINER_OPEN_COMMANDS } from '../../constants/backup-container-commands.constants';
import { BACKUP_EXIT_CODES } from '../../constants/backup-model.constants';
import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import { COMPLETE, createSwarmRuns, dump, plain, RUN, task, warningsOf } from '../../testing/backup-swarm.testing';
import { restoreScriptInput } from '../backup-restore-input.utils';

describe('exports of databases during a restore', () => {
  let host: BackupFakeHost;
  const { backup, restore } = createSwarmRuns(() => host);

  afterEach(() => host.remove());

  const swarmDump = { ...dump, service: 'shop_db', volume: 'shop_db' };
  /** The swarm runs the task again when the import looks for it. */
  const startAfterWrite = () =>
    host.write(
      'on-ps',
      '#!/bin/bash\n[[ "$1" != *volume=shop_db* ]] || ! grep -q "^write" "$FAKE/actions" || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task9"\n',
      0o755,
    );
  const again = () => {
    host = new BackupFakeHost([task({ id: 'task9', name: 'shop_db.1.new', running: false })], ['shop_db']);
    startAfterWrite();
  };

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

      expect(warningsOf(done.result)).toEqual(['swarm_import_no_space:shop_db']);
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
      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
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
    expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db', 'swarm_service_not_running:shop_db']);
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
      expect(warningsOf(done.result)).toEqual([]);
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

      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions).toContain(`import shop_db.1.new: data of shop_db.1.new ${COMPLETE}`);
    });

    it('is not taken for a complete one in another container', () => {
      host = new BackupFakeHost([plain({ mounts: [] })], ['shop_db']);
      breakFilter(1);
      const done = restore({ dumps: [{ ...dump, container: 'old-db-1' }] });

      expect(warningsOf(done.result)).toEqual(['import_failed:old-db-1']);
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

      expect(warningsOf(done.result)).toEqual(['swarm_import_failed:shop_db']);
      expect(done.actions).toEqual(['write /data/volumes/shop_db/_data']);
    });

    it('is imported with the size of the backup, or without one from an older backup', () => {
      const content = 'CREATE ROLE app;\n-- PostgreSQL database cluster dump complete\n';

      for (const size of [content.length, null]) {
        again();
        host.write('export', content);
        expect(warningsOf(restore({ dumps: [{ ...swarmDump, size }] }).result)).toEqual([]);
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
    expect(warningsOf(done.result)).toEqual(['swarm_service_not_running:shop_db']);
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
    expect(warningsOf(done.result)).toEqual(['swarm_import_host_network:shop_db']);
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
    expect(warningsOf(restore({ dumps: [dump] }).result)).toEqual(['import_failed:shop_db.1.abc']);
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
