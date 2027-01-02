import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { BackupFakeHost, type FakeContainer } from '../../testing/backup-fake-host.testing';
import { createLockedRuns, DATA, ID, META, RUN, task, VOLUME } from '../../testing/backup-locked-volume.testing';

import { buildBackupRecoverScript } from './backup-host-script.utils';

describe('restore of volumes locked to their node', () => {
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
