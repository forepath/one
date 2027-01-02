import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REMEMBERED_FOLDERS } from '../../constants/backup-host.constants';
import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { parseBackupHostResult } from '../backup-parse.utils';

import { buildLinkGuardScript } from './backup-links.utils';
import { buildRestoreScript } from './backup-restore-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'a'.repeat(64);
const app = { id: 'app1', name: 'app', mounts: ['bind|true||@/srv/app|/app'] };

describe('links in the folders of containers', () => {
  let host: BackupFakeHost;

  beforeEach(() => {
    host = new BackupFakeHost([app]);
    ['srv/app/data', 'srv/other/data', 'etc/apk'].forEach((folder) =>
      mkdirSync(join(host.root, folder), { recursive: true }),
    );
    // The container replaced a folder; the administrator uses a link of their own.
    symlinkSync(join(host.root, 'etc'), join(host.root, 'srv/app/conf'));
    symlinkSync(join(host.root, 'srv/other'), join(host.root, 'srv/mine'));
  });

  afterEach(() => host.remove());

  const read = (name: string) => readFileSync(join(host.root, name), 'utf-8').replaceAll(host.root, '');
  const backup = (paths: string[], volumes: string[] = []) => {
    rmSync(join(host.root, 'uploaded'), { force: true });
    const done = host.run(
      buildBackupRunScript({
        runId: RUN,
        entireServer: false,
        paths: paths.map((path) => host.local(`@${path}`)),
        excludes: [],
        projects: [],
        volumes,
        stopContainers: false,
        pauseSeconds: null,
        createSet: false,
        check: false,
      }),
      RUN,
    );

    return {
      warnings: parseBackupHostResult(host.report(done.result), RUN).warnings,
      files: existsSync(join(host.root, 'uploaded')) ? read('uploaded').split('\n').filter(Boolean) : [],
    };
  };
  const restore = (extra: Partial<RestoreScriptInput>) => {
    const { code, actions } = host.run(
      buildRestoreScript({
        runId: RUN,
        scope: 'files',
        filesSnapshot: SNAP,
        paths: [],
        folder: null,
        projects: [],
        volumes: [],
        dumps: [],
        importDatabases: false,
        overwrite: true,
        os: null,
        ...extra,
      }),
      RUN,
    );

    return { code, actions: actions.map((action) => action.replaceAll(host.root, '')) };
  };

  it('do not lead a backup to files of the server', () => {
    expect(backup(['/srv/app/conf/apk', '/srv/app/data'])).toEqual({
      warnings: ['path_through_link:/srv/app/conf/apk'],
      files: ['/srv/app/data'],
    });
    // The link itself is stored as a link, and one that no container could have made is followed.
    expect(backup(['/srv/app/conf', '/srv/mine/data'])).toEqual({
      warnings: [],
      files: ['/srv/app/conf', '/srv/mine/data'],
    });
  });

  it('do not lead a backup of a volume to files of the server', () => {
    mkdirSync(join(host.root, 'data/volumes/linked/_data'), { recursive: true });
    host.write('device-linked', host.local('@/srv/app/conf/apk\n'));

    expect(backup(['/srv/app/data'], ['linked'])).toEqual({
      warnings: ['path_through_link:linked'],
      files: ['/srv/app/data'],
    });
    expect(restore({ scope: 'volumes', volumes: [{ name: 'linked', mountpoint: '/x' }] })).toEqual({
      code: 36,
      actions: [],
    });
  });

  it('do not lead a restore of files to other places of the server', () => {
    const paths = [host.local('@/srv/app/conf/apk')];

    expect(restore({ paths })).toEqual({ code: 36, actions: [] });
    expect(restore({ paths: ['/a'], folder: host.local('@/srv/app/conf/new') })).toEqual({ code: 36, actions: [] });
    // A link at the end is replaced by restic, and links of the administrator work.
    expect(restore({ paths: [host.local('@/srv/app/conf')] }).code).toBe(0);
    expect(restore({ paths: [host.local('@/srv/mine/data')] }).code).toBe(0);
  });

  it('files that are the same already count as restored, unknown ones do not', () => {
    const paths = [host.local('@/srv/app/data')];

    host.write('summary', '{"message_type":"summary","files_restored":2,"files_skipped":1,"bytes_skipped":2}\n');
    expect(restore({ paths }).code).toBe(0);
    host.write('summary', '{"message_type":"summary"}\n');
    expect(restore({ paths }).code).toBe(36);
  });

  it('do not lead an export to other places of the server', () => {
    const dumps = [
      { snapshotId: SNAP, file: 'a.postgres', engine: 'postgres' as const, container: 'a', project: null },
    ];

    expect(restore({ scope: 'dump', dumps, folder: host.local('@/srv/app/conf/apk') })).toEqual({
      code: 36,
      actions: [],
    });
    // Waiting under the name of the export: it is replaced, not written to.
    host.write('victim', 'orig');
    symlinkSync(join(host.root, 'victim'), join(host.root, 'srv/app/data/a.postgres'));
    expect(restore({ scope: 'dump', dumps, folder: host.local('@/srv/app/data') }).code).toBe(0);
    expect(read('victim')).toBe('orig');
    expect(read('srv/app/data/a.postgres')).toContain('PostgreSQL');
  });

  it('do not lead the restore of a project to other places of the server', () => {
    const project = { name: 'shop', configFiles: [], volumes: [], binds: [] };

    expect(
      restore({ scope: 'projects', projects: [{ ...project, directory: host.local('@/srv/app/conf/apk') }] }),
    ).toEqual({ code: 36, actions: [] });
    expect(
      restore({
        scope: 'projects',
        projects: [
          { ...project, directory: host.local('@/srv/other/data'), binds: [host.local('@/srv/app/conf/apk')] },
        ],
      }).actions,
    ).not.toContain('write /');
  });

  it('are switched off for everything that reads or writes data as root', () => {
    backup(['/srv/app/data']);
    expect(read('guarded')).toMatch(/restic .* backup .*--files-from-verbatim/);
    expect(read('shielded')).toBe('/srv/app\n');

    host.write('guarded', '');
    restore({ paths: [host.local('@/srv/app/data')] });
    expect(read('guarded')).toMatch(
      /^(rooted mkdir -p -- \S+-view\/\n)+rooted .*restic .* restore .*--target \S+-view\/ --include-file/,
    );
    expect(read('rooted')).toBe('/srv/app/\n');
  });

  it('of containers that are gone are known from earlier runs', () => {
    backup(['/srv/other/data']);
    rmSync(join(host.root, 'docker/c/app1'));

    expect(backup(['/srv/app/conf/apk', '/srv/app/data'])).toEqual({
      warnings: ['path_through_link:/srv/app/conf/apk'],
      files: ['/srv/app/data'],
    });
    expect(restore({ paths: [host.local('@/srv/app/conf/apk')] })).toEqual({ code: 36, actions: [] });
  });

  it('are known from the backup on another server', () => {
    rmSync(join(host.root, 'docker/c/app1'));
    const paths = [host.local('@/srv/app/conf/apk')];

    expect(restore({ paths, containerFolders: [host.local('@/srv/app')] })).toEqual({ code: 36, actions: [] });
  });

  it('never lead to where the server reads its own settings, whoever made them', () => {
    rmSync(join(host.root, 'docker/c/app1'));
    symlinkSync('/etc', join(host.root, 'srv/other/data/up'));

    expect(restore({ paths: [host.local('@/srv/other/data/up/cron.d')] })).toEqual({ code: 36, actions: [] });
  });

  it('are remembered as Docker reports them, and not without end', () => {
    const list = 'var/lib/decabill/backup-manager/folders';

    backup(['/srv/other/data']);
    expect(read(list)).toBe('/srv/app\n');

    host.write(
      list,
      Array.from({ length: REMEMBERED_FOLDERS + 50 }, (_value, index) => `/srv/old/${index}\n`).join(''),
    );
    host.set({ ...app, mounts: [...app.mounts, 'bind|true||@/srv/a\tb|/x', 'bind|false||@/srv/read|/y'] });
    backup(['/srv/other/data']);
    const remembered = read(list).trim().split('\n');

    expect(remembered).toHaveLength(REMEMBERED_FOLDERS);
    expect(remembered.at(-1)).toBe('/srv/app');
    expect(remembered[0]).toBe('/srv/old/51');
  });

  it('stop everything while Docker does not say which folders are in use', () => {
    host.write('docker-hangs', '1000');

    expect(backup(['/srv/app/data']).files).toEqual([]);
    expect(restore({ paths: [host.local('@/srv/app/data')] })).toEqual({ code: 35, actions: [] });
  });

  it('stop everything as well while a single container gives no answer', () => {
    host.write('stuck', '');

    expect(backup(['/srv/app/data']).files).toEqual([]);
    expect(restore({ paths: [host.local('@/srv/app/conf/apk')] })).toEqual({ code: 35, actions: [] });
    expect(restore({ paths: [host.local('@/srv/app/data')] })).toEqual({ code: 35, actions: [] });
  });

  describe('a network drive that does not answer', () => {
    beforeEach(() => {
      ['nas/share', 'srv/app/nas'].forEach((folder) => mkdirSync(join(host.root, folder), { recursive: true }));
      host.write('drives', host.local('/ ext4\n@/nas nfs4\n'));
      host.set({ ...app, mounts: [...app.mounts, 'bind|true||@/nas/share|/share'] });
    });

    it('is left out, and everything else goes on', () => {
      expect(backup(['/srv/app/data'])).toEqual({ warnings: [], files: ['/srv/app/data'] });
      expect(backup(['/nas/share', '/srv/app/data'])).toEqual({
        warnings: ['path_no_answer:/nas/share'],
        files: ['/srv/app/data'],
      });
      expect(restore({ paths: [host.local('@/srv/app/data')] }).code).toBe(0);
    });

    it('is no place for a restore, also not through a link of the administrator', () => {
      symlinkSync(join(host.root, 'nas'), join(host.root, 'srv/drive'));
      expect(restore({ paths: ['/a'], folder: host.local('@/srv/drive/x') })).toEqual({ code: 36, actions: [] });
      expect(restore({ paths: ['/a'], folder: host.local('@/nas/share') })).toEqual({ code: 36, actions: [] });
    });

    it('is never asked without a time limit, also when a volume or a link leads there', () => {
      const id = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
      const data = join(host.lock(id, 'far', { used: '' }), 'data');

      rmSync(data, { recursive: true });
      symlinkSync(join(host.root, 'nas/share'), data);
      symlinkSync(join(host.root, 'nas/share'), join(host.root, 'srv/drive'));
      mkdirSync(join(host.root, 'data/volumes/near/_data'), { recursive: true });

      expect(backup(['/srv/app/data'], ['far'])).toEqual({
        warnings: ['path_no_answer:far'],
        files: ['/srv/app/data'],
      });
      expect(restore({ paths: [host.local('@/srv/app/data')] }).code).toBe(0);
      expect(restore({ paths: [host.local('@/srv/drive')] }).code).toBe(0);
      expect(restore({ scope: 'volumes', volumes: [{ name: 'near', mountpoint: '/x' }] }).code).toBe(0);
      expect(restore({ scope: 'volumes', volumes: [{ name: 'far', mountpoint: '/x', id }] }).code).toBe(36);
      expect(existsSync(join(host.root, 'hangs')) ? read('hangs') : '').toBe('');
    });

    it('is named as the reason, and no container is blamed for it', () => {
      symlinkSync(join(host.root, 'nas'), join(host.root, 'srv/drive'));

      expect(backup(['/srv/drive/share', '/srv/app/data'])).toEqual({
        warnings: ['path_no_answer:/srv/drive/share'],
        files: ['/srv/app/data'],
      });
    });
  });

  it('are left alone in folders that make a container the master of the server', () => {
    host.set({
      ...app,
      mounts: ['/', '/etc', '/usr/share', '/run/x', '/var/lib/decabill'].map((path) => `bind|true||${path}|/x`),
    });
    backup(['/srv/other/data']);

    // Without /etc/resolv.conf, which is a link, no target could be reached.
    expect(
      read('shielded')
        .split('\n')
        .filter((folder) => folder !== '/usr/share'),
    ).toEqual(['/srv/other/data', '']);
    // Not one of those: customers keep data there.
    expect(read('shielded').split('\n')).toContain('/usr/share');
  });
});

/** Needs a kernel that lets a normal user open namespaces; real servers run this as root. */
const canUnshare = spawnSync('unshare', ['-rm', 'mount', '-t', 'tmpfs', 'x', '/mnt']).status === 0;

(canUnshare ? describe : describe.skip)('the namespace in which links are switched off', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'decabill-backup-spec-'));
    ['data/real dir', 'secret', 'copy/1'].forEach((folder) => mkdirSync(join(root, folder), { recursive: true }));
    writeFileSync(join(root, 'secret/file'), 'SECRET');
    writeFileSync(join(root, 'data/real dir/file'), 'mine');
    writeFileSync(join(root, 'copy/1/file'), 'copy');
    writeFileSync(join(root, 'writable'), `${root}/data\n${root}/gone\n`);
    symlinkSync(join(root, 'secret'), join(root, 'data/link'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const inside = (command: string, overlay = '') => {
    writeFileSync(join(root, 'copy/overlay'), overlay);

    return spawnSync(
      'bash',
      [
        '-c',
        `STATE=/none; TOOLS=/none\n${buildLinkGuardScript()}\nunshare -rm bash -c "$SHIELD" shield "${root}/writable" "${root}/copy/overlay" bash -c '${command}'`,
      ],
      { encoding: 'utf-8', cwd: root },
    );
  };

  it('tells a link of the system itself from one that nobody knows', () => {
    const script = `STATE=/none; TOOLS=/none; SEC=/etc/sec\n${buildLinkGuardScript()}
mkdir -p "$SEC" /etc/rc.d/init.d /mnt/old; : > "$SEC/writable"; : > "$SEC/dead"
ln -s rc.d/init.d /etc/init.d; ln -s /etc/rc.d /mnt/old/up
for p in /etc/init.d /etc/init.d/x /mnt/old/up/init.d; do if astray "$p"; then echo "no: $ASTRAY"; else echo "$ARRIVED"; fi; done`;
    const done = spawnSync(
      'unshare',
      ['-rm', 'bash', '-c', `mount -t tmpfs x /etc; mount -t tmpfs x /mnt; ${script}`],
      {
        encoding: 'utf-8',
      },
    );

    expect(done.stdout.split('\n')).toEqual([
      '/etc/rc.d/init.d',
      '/etc/rc.d/init.d/x',
      'no: leads through a link to settings of the server',
      '',
    ]);
  });

  it('reads and writes nothing through a link, not even one made meanwhile', () => {
    expect(inside('cat "data/real dir/file"').stdout).toBe('mine');
    expect(inside('readlink data/link').stdout).toBe(`${root}/secret\n`);
    expect(inside('cat data/link/file').stdout).toBe('');
    expect(inside('ln -s ../secret data/new; cat data/new/file').stdout).toBe('');
    expect(inside('echo evil > data/link/file; echo evil > data/link/other').status).not.toBe(0);
    expect(readFileSync(join(root, 'secret/file'), 'utf-8')).toBe('SECRET');
    expect(existsSync(join(root, 'secret/other'))).toBe(false);
  });

  /** Writes below the view of the server, as a restore does. */
  const write = (command: string) =>
    spawnSync(
      'bash',
      [
        '-c',
        `STATE=/none; TOOLS=/none\n${buildLinkGuardScript()}\nmkdir -p view; echo "${root}" > into; unshare -rm bash -c "$ROOTED" rooted "${root}/view" "${root}/into" bash -c 'cd "view${root}" && ${command}'`,
      ],
      { encoding: 'utf-8', cwd: root },
    );

  it('lets a restore replace the folder of a container and link files across two of them', () => {
    mkdirSync(join(root, 'cache'));
    const done = write('rm -r cache && echo file > cache && ln "data/real dir/file" copy/2 && mv copy moved');

    expect(done).toMatchObject({ status: 0, stderr: '' });
    expect(readFileSync(join(root, 'cache'), 'utf-8')).toBe('file\n');
    expect(statSync(join(root, 'moved/2')).ino).toBe(statSync(join(root, 'data/real dir/file')).ino);
    expect(readdirSync(join(root, 'view'))).toEqual([]);
  });

  it('writes nothing through a link, wherever it is and whoever made it', () => {
    symlinkSync(join(root, 'secret'), join(root, 'anywhere'));

    expect(write('echo evil > data/link/file').status).not.toBe(0);
    expect(write('echo evil > anywhere/file').status).not.toBe(0);
    expect(write('ln -s ../secret new; echo evil > new/other').status).not.toBe(0);
    expect(write('rm data/link && mkdir data/link && echo mine > data/link/file').status).toBe(0);
    expect(readFileSync(join(root, 'secret/file'), 'utf-8')).toBe('SECRET');
    expect(existsSync(join(root, 'secret/other'))).toBe(false);
  });

  it('shows the copy in place of the data, but never over the target of a link', () => {
    expect(inside('cat "data/real dir/file"', `1|${root}/data/real dir\n`).stdout).toBe('copy');
    const swapped = inside('echo ran', `1|${root}/data/link\n`);

    expect(swapped.status).toBe(1);
    expect(swapped.stdout).toBe('');
    expect(swapped.stderr).toContain('could not be switched off');
  });
});
