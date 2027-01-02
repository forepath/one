import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_EXIT_CODES } from '../../constants/backup-model.constants';
import { BackupFakeHost, type FakeContainer } from '../../testing/backup-fake-host.testing';
import { createLockedRuns, DATA, ID, META, RUN, task, VOLUME } from '../../testing/backup-locked-volume.testing';
import { parseBackupHostResult } from '../backup-parse.utils';

describe('volumes locked to their node', () => {
  let host: BackupFakeHost;
  let home: string;
  const { backup, restore } = createLockedRuns(() => host);
  const start = (files: Record<string, string>, containers: FakeContainer[] = []) => {
    host = new BackupFakeHost(containers);
    home = host.lock(ID, VOLUME, files);
  };
  const state = (name: string) =>
    existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf-8').trim() : null;

  afterEach(() => host.remove());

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
});
