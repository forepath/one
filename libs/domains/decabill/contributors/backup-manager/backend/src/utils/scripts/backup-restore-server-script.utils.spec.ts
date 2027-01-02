import { spawnSync } from 'node:child_process';

import { BACKUP_EXIT_CODES } from '../../constants/backup-model.constants';
import { RESTORE_PROTECTED_ETC } from '../../constants/backup-protected-folders.constants';
import { BackupFakeHost } from '../../testing/backup-fake-host.testing';
import { RUN, SNAP } from '../../testing/backup-swarm.testing';
import { isSystemPath } from '../backup-path.utils';

import { buildRestoreScript } from './backup-restore-script.utils';

describe('restore of an entire server', () => {
  let host: BackupFakeHost;

  afterEach(() => host.remove());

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
});
