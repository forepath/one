import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_EXIT_CODES } from '../constants/backup-manager.constants';

import { BackupFakeHost, type FakeContainer } from './__fixtures__/backup-fake-host';
import { buildBackupRecoverScript } from './backup-host-script.utils';
import { parseBackupHostResult } from './backup-parse.utils';
import { buildRestoreScript, type RestoreScriptInput } from './backup-restore-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'a'.repeat(64);
const ID = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
const VOLUME = `dcb_${ID.replace(/-/g, '')}`;
const DATA = `/var/lib/decabill/volumes/${ID}/data`;
const META = `{"id":"${ID}","stack":"shop","service":"db","volume":"data"}`;
const task = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'task1',
  name: 'shop_db.1.abc',
  labels: { 'com.docker.swarm.task.id': 'abc', 'com.docker.swarm.service.name': 'shop_db' },
  mounts: [`volume|true|${VOLUME}|@/data/volumes/${VOLUME}/_data|/data`],
  ...extra,
});

describe('volumes locked to their node', () => {
  let host: BackupFakeHost;
  let home: string;

  afterEach(() => host.remove());

  const start = (files: Record<string, string>, containers: FakeContainer[] = []) => {
    host = new BackupFakeHost(containers);
    home = host.lock(ID, VOLUME, files);
  };
  const state = (name: string) =>
    existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf-8').trim() : null;
  const backup = (volumes = [VOLUME], entireServer = false) => {
    const done = host.run(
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
    const uploaded = join(host.root, 'uploaded');

    return {
      ...done,
      report: parseBackupHostResult(host.report(done.result), RUN),
      files: existsSync(uploaded)
        ? readFileSync(uploaded, 'utf-8').replaceAll(host.root, '').split('\n').filter(Boolean)
        : [],
    };
  };
  const restore = (extra: Partial<RestoreScriptInput> = {}) => {
    const done = host.run(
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

  describe('backup', () => {
    it('reads the real folder, not the mount point, and keeps id, counter and description', () => {
      start({ 'data/PG_VERSION': '16', used: '', count: '7\n', 'meta.json': META });
      const done = backup();

      expect(done.code).toBe(0);
      expect(done.files).toEqual(
        [DATA, `${DATA}/../used`, `${DATA}/../count`, `${DATA}/../meta.json`].map((path) => join(path)).sort(),
      );
      expect(done.report.warnings).toEqual([]);
      expect(done.report.manifest.volumes).toEqual([
        expect.objectContaining({ name: VOLUME, id: ID, count: 7, mountpoint: DATA, label: 'shop_data' }),
      ]);
    });

    it('reads the folder behind the driver options as well', () => {
      host = new BackupFakeHost([], ['linked']);
      host.write('device-linked', host.local('@/etc\n'));

      expect(backup(['linked']).files).toEqual(['/etc']);
    });

    it('never reports an emptied or missing folder as a backup', () => {
      start({ used: '', count: '7\n' });
      const emptied = backup();

      expect(BACKUP_EXIT_CODES[emptied.code as keyof typeof BACKUP_EXIT_CODES]).toBe('nothing_to_back_up');
      expect(emptied.report.warnings).toEqual([`volume_empty:${VOLUME}`]);

      rmSync(join(home, 'data'), { recursive: true });
      const missing = backup();

      expect(BACKUP_EXIT_CODES[missing.code as keyof typeof BACKUP_EXIT_CODES]).toBe('nothing_to_back_up');
      expect(missing.report.warnings).toEqual([`volume_missing:${VOLUME}`]);
    });

    it('saves a volume no service used yet, and names a blocked one', () => {
      start({});
      expect(backup()).toMatchObject({ code: 0, files: [DATA], report: { warnings: [] } });

      host.remove();
      start({ 'data/a': '1', used: '', blocked: 'outdated\n' });
      expect(backup().report.warnings).toEqual([`volume_blocked:${VOLUME}`]);
    });

    it('finds the data when Docker lost the definition', () => {
      start({ 'data/a': '1', used: '' });
      rmSync(join(host.root, 'data/volumes', VOLUME), { recursive: true });

      expect(backup().files).toContain(DATA);
      expect(backup([], true).report.manifest.volumes).toEqual([expect.objectContaining({ name: VOLUME, id: ID })]);
    });
  });

  describe('restore', () => {
    const old = { 'data/old': '1', used: '', count: '7\n', 'meta.json': META };

    it('writes the data aside and opens the lock as the last step', () => {
      start({ ...old, blocked: 'empty\n' });
      // Seen while the files are written: nothing can start.
      host.write(
        'on-write',
        `#!/bin/bash\ncd "${home}"; echo "$(cat blocked) $([ -e data ] || echo aside)" >> "$FAKE/actions"\n`,
        0o755,
      );
      const before = Math.floor(Date.now() / 1000);
      const done = restore();

      expect(done).toMatchObject({ code: 0, warnings: [] });
      expect(done.actions).toEqual(['watch', `write ${DATA.replace(/data$/, 'restoring')}`, 'restoring aside']);
      expect(readdirSync(home).sort()).toEqual(['count', 'data', 'meta.json', 'restored', 'used']);
      expect(state('data/restored')).toBe('restored');
      expect(state('meta.json')).toBe(META);
      // Time of the restore and of the snapshot, for the Containers add-on.
      const [at, backupAt] = (state('restored') ?? '').split(' ').map(Number);

      expect(at).toBeGreaterThanOrEqual(before);
      expect(backupAt).toBe(Date.parse('2026-12-30T02:04:05Z') / 1000);
      // Above everything counted before, also on another server.
      expect(Number(state('count'))).toBeGreaterThan(1_700_000_000);
    });

    it('stays above a counter that is already higher', () => {
      start({ ...old, count: '99999999999\n' });
      restore();

      expect(state('count')).toBe('100000000000');
    });

    it('leaves the volume blocked when it fails or is cut off, and a second attempt opens it', () => {
      start({ ...old, restored: '1700000000 1600000000\n' });
      host.write('restore-fails', '');

      expect(BACKUP_EXIT_CODES[restore().code as keyof typeof BACKUP_EXIT_CODES]).toBe('restore_failed');
      expect(state('blocked')).toBe('restoring');
      expect(existsSync(join(home, 'data'))).toBe(false);
      expect(existsSync(join(home, 'mount'))).toBe(false);
      expect(state('restored')).toBeNull();

      rmSync(join(host.root, 'restore-fails'));
      expect(restore().code).toBe(0);
      expect(state('blocked')).toBeNull();
      expect(state('data/restored')).toBe('restored');
    });

    it('creates the volume on another server with its id', () => {
      host = new BackupFakeHost();
      expect(restore().code).toBe(0);
      home = join(host.root, 'var/lib/decabill/volumes', ID);

      expect(readdirSync(home).sort()).toEqual(['count', 'data', 'meta.json', 'restored', 'used']);
      expect(state('meta.json')).toContain(ID);
    });

    it('gives everything back when a task starts after the lock', () => {
      start({ ...old, blocked: 'outdated\n' }, [task({ running: false })]);
      host.write(
        'on-ps',
        `#!/bin/bash\n[ "$(cat "${home}/blocked")" != restoring ] || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n`,
        0o755,
      );
      const done = restore();

      expect(done).toMatchObject({ code: 37, actions: ['watch'], warnings: ['swarm_task_running:shop_db'] });
      expect(state('blocked')).toBe('outdated');
      expect(state('data/old')).toBe('1');
    });

    it('goes on while the service fails at the lock again and again', () => {
      start({ ...old, blocked: 'empty\n' }, [task({ running: false, age: 2 })]);

      expect(restore().code).toBe(0);
    });

    it('refuses a plain volume of the same name and existing data', () => {
      start(old);
      host.write(`device-${VOLUME}`, '');
      host.write(`label-${VOLUME}`, '');
      expect(BACKUP_EXIT_CODES[restore().code as keyof typeof BACKUP_EXIT_CODES]).toBe('volume_conflict');

      host.remove();
      start(old);
      expect(BACKUP_EXIT_CODES[restore({ overwrite: false }).code as keyof typeof BACKUP_EXIT_CODES]).toBe(
        'project_exists',
      );
      expect(state('data/old')).toBe('1');

      host.remove();
      start({ used: '', count: '7\n', 'meta.json': META });
      expect(restore({ overwrite: false }).code).toBe(0);
    });
  });

  describe('a path of the customer behind the lock', () => {
    const linked = (path: string, files: Record<string, string>) => {
      start({ used: '', count: '7\n', 'meta.json': META });
      rmSync(join(home, 'data'), { recursive: true });
      Object.entries(files).forEach(([name, content]) => host.write(name, content));
      symlinkSync(host.local(`@${path}`), join(home, 'data'));
    };

    it('saves the path itself, never only the link', () => {
      linked('/data/shop', {});
      host.write('data/shop', 'a file');
      const done = backup();

      expect(done.files).toContain('/data/shop');
      expect(done.files).not.toContain(DATA);
      expect(done.report.manifest.volumes).toEqual([expect.objectContaining({ id: ID, mountpoint: '/data/shop' })]);
    });

    it('never saves an emptied path as a backup', () => {
      linked('/data', {});

      expect(backup().report.warnings).toEqual([]);
      rmSync(join(host.root, 'data'), { recursive: true });
      host.write('emptied', '');
      rmSync(join(home, 'data'));
      symlinkSync(host.local('@/emptied'), join(home, 'data'));
      expect(backup().report.warnings).toEqual([`volume_empty:${VOLUME}`]);
    });

    it('writes to the path and keeps the link, also on another server', () => {
      linked('/data', {});
      const volumes = () => [{ name: VOLUME, mountpoint: host.local('@/data'), id: ID }];

      expect(restore({ volumes: volumes() })).toMatchObject({ code: 0, actions: ['watch', 'write /data'] });
      expect(lstatSync(join(home, 'data')).isSymbolicLink()).toBe(true);

      host.remove();
      host = new BackupFakeHost();
      home = join(host.root, 'var/lib/decabill/volumes', ID);
      host.write('data/theirs', '1');
      expect(restore({ volumes: volumes(), overwrite: false }).code).toBe(34);
      expect(restore({ volumes: volumes() })).toMatchObject({ code: 0, actions: ['watch', 'write /data'] });
      expect(lstatSync(join(home, 'data')).isSymbolicLink()).toBe(true);
      expect(state('blocked')).toBeNull();
    });

    it('does not take a system folder over as a volume', () => {
      const field = (text: string) => `:${Buffer.from(text).toString('base64')}`;
      const volumes = (path: string) =>
        parseBackupHostResult(`@volume ${[VOLUME, path, ID, '1', ''].map(field).join(' ')}\n`, RUN).manifest.volumes;

      expect(volumes('/srv/shop')).toHaveLength(1);
      expect(volumes('/var/lib/shop')).toHaveLength(1);
      expect(volumes('/etc/shop')).toEqual([]);
      expect(volumes('/var/lib/docker/swarm')).toEqual([]);
      expect(volumes('/')).toEqual([]);
    });
  });

  describe('files in a locked volume', () => {
    const old = { 'data/old': '1', used: '', count: '7\n', 'meta.json': META };
    const file = (path = `${DATA}/PG_VERSION`) => restore({ scope: 'files', volumes: [], paths: [path] });

    it('restores them under the lock', () => {
      start(old);
      host.write(
        'on-write',
        `#!/bin/bash\ncd "${home}"; echo "$(cat blocked) $([ -e data ] || echo aside)" >> "$FAKE/actions"\n`,
        0o755,
      );
      const done = file();

      expect(done.code).toBe(0);
      expect(done.actions).toEqual(['watch', `write ${DATA.replace(/data$/, 'restoring')}`, 'restoring aside']);
      expect(readdirSync(home).sort()).toEqual(['count', 'data', 'meta.json', 'used']);
      expect(state('data/old')).toBe('1');
    });

    it('never completes a missing or blocked volume with them', () => {
      start({ used: '', blocked: 'missing\n' });
      rmSync(join(home, 'data'), { recursive: true });
      expect(BACKUP_EXIT_CODES[file().code as keyof typeof BACKUP_EXIT_CODES]).toBe('volume_incomplete');
      expect(state('blocked')).toBe('missing');
      expect(existsSync(join(home, 'data'))).toBe(false);

      host.remove();
      start({ ...old, blocked: 'outdated\n' });
      expect(file()).toMatchObject({ code: 40, actions: [] });
      expect(state('blocked')).toBe('outdated');
    });

    it('locks a volume that stands for the folder', () => {
      start({ used: '', count: '7\n', 'meta.json': META });
      rmSync(join(home, 'data'), { recursive: true });
      host.write('srv', '');
      rmSync(join(host.root, 'srv'));
      mkdirSync(join(host.root, 'srv/shop'), { recursive: true });
      symlinkSync(host.local('@/srv/shop'), join(home, 'data'));

      expect(file(host.local('@/srv/shop/a')).actions[0]).toBe('watch');
      expect(state('blocked')).toBeNull();

      host.write(`var/lib/decabill/volumes/${ID}/blocked`, 'missing\n');
      expect(file(host.local('@/srv')).code).toBe(40);
    });

    it('stays blocked when only a part was written', () => {
      start(old);
      host.write('restore-fails', '');
      file();

      expect(state('blocked')).toBe('restoring');
      expect(existsSync(join(home, 'data'))).toBe(false);
      expect(existsSync(join(home, 'locked'))).toBe(false);
    });
  });

  describe('state from before the lock', () => {
    const old = { 'data/old': '1', used: '', count: '7\n', 'meta.json': META };

    it('keeps the mark of an earlier restore that broke off', () => {
      start({ used: '', count: '7\n', 'meta.json': META, blocked: 'restoring\n' }, [task({ running: false })]);
      rmSync(join(home, 'data'), { recursive: true });
      symlinkSync(host.local('@/data'), join(home, 'restoring'));
      // Another restore locks it and is refused before it writes.
      host.write(
        'on-ps',
        `#!/bin/bash\n[ ! -e "${home}/locked" ] || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n`,
        0o755,
      );

      expect(restore({ volumes: [{ name: VOLUME, mountpoint: host.local('@/data'), id: ID }] }).code).toBe(37);
      expect(state('blocked')).toBe('restoring');
      expect(lstatSync(join(home, 'restoring')).isSymbolicLink()).toBe(true);
    });

    it('does not mark a volume as used that never was', () => {
      start({ 'meta.json': META }, [task({ running: false })]);
      host.write(
        'on-ps',
        `#!/bin/bash\n[ ! -e "${home}/locked" ] || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n`,
        0o755,
      );
      expect(restore().code).toBe(37);
      expect(readdirSync(home).sort()).toEqual(['data', 'meta.json']);

      // Nor does the restore of an empty backup.
      host.set(task({ running: false }));
      rmSync(join(host.root, 'on-ps'));
      host.write('restores-nothing', '');
      expect(restore().code).toBe(0);
      expect(readdirSync(home).sort()).toEqual(['count', 'data', 'meta.json', 'restored']);
    });

    it('gives the service back when the backup cannot be read', () => {
      start(old);
      host.write('unreadable', '');

      expect(restore().code).toBe(36);
      expect(readdirSync(home).sort()).toEqual(['count', 'data', 'meta.json', 'used']);
      expect(state('data/old')).toBe('1');
    });

    it.each(['the next backup', 'the next restore', 'the watcher'])(
      'undoes a lock that a restart of the server left behind: %s',
      (who) => {
        start({
          used: '',
          count: '7\n',
          'meta.json': META,
          blocked: 'restoring\n',
          locked: `1 0 0 0 ${RUN.slice(0, 8)}-old\n`,
        });
        rmSync(join(home, 'data'), { recursive: true });
        host.write(`var/lib/decabill/volumes/${ID}/keep`, '');
        mkdirSync(join(home, 'restoring'));
        host.write(`var/lib/decabill/volumes/${ID}/restoring/old`, '1');

        if (who === 'the next backup') {
          expect(backup().files).toContain(DATA);
        } else if (who === 'the next restore') {
          // It is refused after it locked the volume itself.
          host.set(task({ running: false }));
          host.write(
            'on-ps',
            `#!/bin/bash\n! grep -qv ${RUN.slice(0, 8)}-old "${home}/locked" || sed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n`,
            0o755,
          );
          expect(restore().code).toBe(37);
        }

        if (who !== 'the watcher') {
          expect(state('data/old')).toBe('1');
          expect(state('blocked')).toBeNull();
          expect(existsSync(join(home, 'locked'))).toBe(false);
        }

        if (who !== 'the watcher') return;

        // The script it runs is written with the lock.
        host.write('keep-undo', '');
        host.write('restore-fails', '');
        restore();
        const undo = join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.undo`);

        expect(readFileSync(undo, 'utf-8')).toContain('unlock_volume');
        rmSync(join(home, 'restoring'), { recursive: true, force: true });
        mkdirSync(join(home, 'restoring'));
        host.write(`var/lib/decabill/volumes/${ID}/locked`, `1 0 0 0 ${RUN}\n`);
        host.write(`var/lib/decabill/backup-manager/runs/${RUN}.held`, `${home}\n`);
        expect(spawnSync('bash', [undo]).status).toBe(0);
        expect(existsSync(join(home, 'data'))).toBe(true);
        expect(state('blocked')).toBeNull();
      },
    );

    it('saves the data where a failed restore left it', () => {
      start({ used: '', count: '7\n', 'meta.json': META, blocked: 'restoring\n' });
      rmSync(join(home, 'data'), { recursive: true });
      mkdirSync(join(home, 'restoring'));
      host.write(`var/lib/decabill/volumes/${ID}/restoring/old`, '1');
      const done = backup();
      const left = DATA.replace(/data$/, 'restoring');

      expect(done.code).toBe(0);
      expect(done.files).toContain(left);
      expect(done.report.manifest.volumes).toEqual([expect.objectContaining({ id: ID, mountpoint: left })]);

      // And such a backup goes back to the usual place.
      expect(restore({ volumes: [{ name: VOLUME, mountpoint: left, id: ID }] }).code).toBe(0);
      expect(state('data/restored')).toBe('restored');
    });
  });

  describe('links on the destination', () => {
    it('finds a folder with very many files in the backup', () => {
      start({ 'data/a': '1', used: '' });
      host.write('many', '');

      expect(restore({ scope: 'files', volumes: [], paths: [`${DATA}/a`] }).code).toBe(0);
    });

    it('does not follow a volume into a system folder', () => {
      start({ used: '', 'meta.json': META });
      rmSync(join(home, 'data'), { recursive: true });
      symlinkSync('/etc/decabill-spec', join(home, 'data'));
      expect(restore({ volumes: [{ name: VOLUME, mountpoint: '/srv/x', id: ID }] })).toMatchObject({
        code: 36,
        actions: [],
      });

      host.remove();
      host = new BackupFakeHost([], ['linked']);
      symlinkSync('/etc', join(host.root, 'escape'));
      host.write('device-linked', host.local('@/escape/decabill-spec\n'));
      expect(restore({ volumes: [{ name: 'linked', mountpoint: '/srv/x' }] })).toMatchObject({ code: 36, actions: [] });
    });

    it('does not follow a file selection or its folder there', () => {
      host = new BackupFakeHost();
      symlinkSync('/usr', join(host.root, 'escape'));
      const link = host.local('@/escape');

      expect(restore({ scope: 'files', volumes: [], paths: [`${link}/spec`] })).toMatchObject({
        code: 36,
        actions: [],
      });
      expect(restore({ scope: 'files', volumes: [], paths: ['/x'], folder: link })).toMatchObject({
        code: 36,
        actions: [],
      });
    });
  });

  describe('services that fail again and again', () => {
    it('notices one that started and ended while the files were written', () => {
      host = new BackupFakeHost(
        [task({ running: false, mounts: ['volume|true|shop_db|@/data/volumes/shop_db/_data|/d'] })],
        ['shop_db'],
      );
      // Writing takes two minutes; the task ran in the first one.
      host.write(
        'on-write',
        '#!/bin/bash\necho 120 > "$FAKE/later"; sed -i "s/^age=.*/age=60/" "$FAKE/docker/c/task1"\n',
        0o755,
      );

      expect(restore({ volumes: [{ name: 'shop_db', mountpoint: '/backup/shop_db' }] })).toMatchObject({
        code: 37,
        warnings: ['swarm_task_running:shop_db'],
      });
    });

    it('notices one in a plain folder as well', () => {
      host = new BackupFakeHost([task({ running: false, mounts: ['bind|true||@/srv/app|/app'] })]);
      host.write(
        'on-write',
        '#!/bin/bash\necho 120 > "$FAKE/later"; sed -i "s/^age=.*/age=60/" "$FAKE/docker/c/task1"\n',
        0o755,
      );

      expect(restore({ scope: 'files', volumes: [], paths: [host.local('@/srv/app/a')] })).toMatchObject({
        code: 37,
        warnings: ['swarm_task_running:shop_db'],
      });
    });

    const plain = (extra: Partial<FakeContainer> = {}) =>
      task({ mounts: ['volume|true|shop_db|@/data/volumes/shop_db/_data|/data'], ...extra });
    const volumes = [{ name: 'shop_db', mountpoint: '/backup/shop_db' }];

    it('refuses the restore between two attempts', () => {
      host = new BackupFakeHost([plain({ running: false, age: 3 })], ['shop_db']);

      expect(restore({ volumes })).toMatchObject({ code: 37, actions: [], warnings: ['swarm_task_running:shop_db'] });
    });

    it('says so when a task started while the files were written', () => {
      host = new BackupFakeHost([plain({ running: false })], ['shop_db']);
      host.write('on-write', '#!/bin/bash\nsed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n', 0o755);

      expect(restore({ volumes })).toMatchObject({
        code: 37,
        actions: ['write /data/volumes/shop_db/_data'],
        warnings: ['swarm_task_running:shop_db'],
      });
    });

    it('looks again right before it writes folders outside the project', () => {
      host = new BackupFakeHost([task({ running: false, mounts: ['bind|true||@/srv/shared|/shared'] })]);
      host.write('on-write', '#!/bin/bash\nsed -i "s/^running=.*/running=true/" "$FAKE/docker/c/task1"\n', 0o755);
      const projects = [
        {
          name: 'old',
          directory: host.local('@/srv/old'),
          configFiles: [],
          volumes: [],
          binds: [host.local('@/srv/shared')],
        },
      ];

      expect(restore({ scope: 'projects', volumes: [], projects })).toMatchObject({
        code: 37,
        actions: ['write /srv/old'],
      });
    });
  });

  describe('swarm state of the server', () => {
    const files = (path: string) => restore({ scope: 'files', volumes: [], paths: [host.local(path)] });

    it.each(['@/data/swarm', '@/data/swarm/certificates/a', '/var/lib/docker/swarm/x'])('refuses %s', (path) => {
      host = new BackupFakeHost();

      expect(files(path)).toMatchObject({ code: 36, actions: [] });
    });

    it('restores a folder above it without it', () => {
      host = new BackupFakeHost();

      expect(files('@/data')).toMatchObject({ code: 0, actions: ['without /swarm', 'write /data/'] });
      expect(files('@/data/volumes/a').actions).toEqual(['write /']);
    });
  });

  it.each(['closed', 'held'])('keeps the undo script for the next run while something is still %s', (left) => {
    const base = `var/lib/decabill/backup-manager/runs/${RUN}`;

    host = new BackupFakeHost([]);
    host.run(':', RUN);
    // Another task holds the lock of the server: the script ends without doing anything.
    host.write(`${base}.undo`, 'exit 0\n');
    host.write(`${base}.${left}`, 'x\n');
    host.run(buildBackupRecoverScript(RUN), RUN);

    expect(existsSync(join(host.root, `${base}.undo`))).toBe(true);
  });

  it('undoes what a lost run left behind', () => {
    host = new BackupFakeHost([{ id: 'app1', name: 'app', running: false }]);
    host.run(':', RUN);
    host.write(`var/lib/decabill/backup-manager/runs/${RUN}.undo`, 'echo undone >> "$FAKE/actions"\n');
    host.write(`var/lib/decabill/backup-manager/runs/${RUN}.stopped`, 'app1\n');
    // The guard of the volumes notices that a moment later.
    host.write('not-yet', '2');
    const done = host.run(buildBackupRecoverScript(RUN), RUN);

    // A container may need a volume that is only given back by that script.
    expect(done.actions).toEqual(['undone', 'start app']);
    expect(existsSync(join(host.root, `var/lib/decabill/backup-manager/runs/${RUN}.undo`))).toBe(false);
  });
});
