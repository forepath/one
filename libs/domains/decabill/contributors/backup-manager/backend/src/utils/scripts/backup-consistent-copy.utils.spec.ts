import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { BadRequestException } from '@nestjs/common';

import { BackupFakeHost, type FakeContainer } from '../../testing/backup-fake-host.testing';
import { parseBackupHostResult } from '../backup-parse.utils';
import { normalizeContainerHandling } from '../backup-plan.utils';

import { buildBackupRunScript } from './backup-run-script.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const DATA = '/data/volumes/shop_db/_data';
const RUNS = `var/lib/decabill/backup-manager/runs/${RUN}`;
const database = (extra: Partial<FakeContainer> = {}): FakeContainer => ({
  id: 'db1',
  name: 'shop-db-1',
  top: 'postgres',
  mounts: ['volume|true|shop_db|@/data/volumes/shop_db/_data|/data'],
  ...extra,
});

describe('copy with paused containers', () => {
  let host: BackupFakeHost;

  beforeEach(() => {
    host = new BackupFakeHost([database()], ['shop_db']);
    host.write(`${DATA.slice(1)}/PG_VERSION`, '16');
  });

  afterEach(() => host.remove());

  const script = (pauseSeconds: number | null, stopContainers = false, entireServer = false) =>
    buildBackupRunScript({
      runId: RUN,
      entireServer,
      paths: [],
      excludes: [],
      projects: [],
      volumes: entireServer ? [] : ['shop_db'],
      stopContainers,
      pauseSeconds,
      createSet: false,
      check: false,
    });
  const backup = (pauseSeconds: number | null = 30, stopContainers = false, entireServer = false) => {
    const done = host.run(script(pauseSeconds, stopContainers, entireServer), RUN);
    const { warnings, manifest } = parseBackupHostResult(host.report(done.result), RUN);

    // Whatever happened: nothing stays behind.
    expect(existsSync(join(host.root, 'var/lib/decabill/backup-manager/copy', RUN))).toBe(false);
    expect(existsSync(join(host.root, `${RUNS}.paused`))).toBe(false);

    return {
      code: done.code,
      // Before each export, see the specs of swarm services.
      actions: done.actions
        .filter((action) => !action.startsWith('clean '))
        .map((action) => action.replace(/^rsync .*/, 'copy')),
      warnings,
      paused: manifest.pausedSeconds ?? null,
    };
  };
  const hook = (name: string, body: string) => host.write(name, `#!/bin/bash\n${body}\n`, 0o755);
  /** Runs in the third round of the copy, while the containers are paused. */
  const whilePaused = (body: string) =>
    hook('on-rsync', `[ "$(grep -c ^rsync "$FAKE/actions")" != 3 ] || { ${body}; }`);

  it('copies while they run, pauses for the changes only and uploads from the copy', () => {
    const done = backup();

    expect(done).toMatchObject({ code: 0, warnings: [] });
    expect(done.actions).toEqual([
      'watch',
      'copy',
      'copy',
      'timer 30s',
      'pause shop-db-1',
      'copy',
      'unpause shop-db-1',
      `shown 1|${DATA}`,
      'copy files',
    ]);
    expect(done.paused).not.toBeNull();
  });

  it('does nothing of this unless it is chosen', () => {
    expect(backup(null).actions).toEqual(['copy files']);
    expect(backup(30, true).actions).toEqual(['stop shop-db-1', 'copy files', 'start shop-db-1']);
  });

  it('pauses only containers that write to the data', () => {
    host.set(database({ id: 'web1', name: 'web', mounts: [`volume|false|shop_db|@${DATA}|/data`] }));
    host.set(database({ id: 'cadvisor1', name: 'monitoring', mounts: ['bind|true||/|/host'] }));
    host.set(database({ id: 'other1', name: 'other', mounts: ['volume|true|other|@/data/volumes/other/_data|/x'] }));

    expect(backup().actions.filter((action) => action.startsWith('pause'))).toEqual(['pause shop-db-1']);
  });

  it('covers the containers of an entire server', () => {
    host.set(database({ id: 'cadvisor1', name: 'monitoring', mounts: ['bind|true||/|/host'] }));

    expect(backup(30, false, true).actions.slice(4)).toEqual([
      'pause shop-db-1',
      'copy',
      'unpause shop-db-1',
      `shown 1|${DATA}`,
      'copy files',
    ]);
  });

  it('leaves a container alone that somebody else paused', () => {
    host.set(database({ paused: true }));
    const done = backup();

    expect(done.actions.filter((action) => /pause/.test(action))).toEqual([]);
    expect(done).toMatchObject({ code: 0, paused: null });
  });

  it('reports a pause that took too long as not consistent', () => {
    // The timer of the server.
    whilePaused(`mapfile -t t < "$FAKE/timer"; bash "\${t[0]}" "\${t[1]}"`);
    const done = backup(7);

    expect(done).toMatchObject({ code: 0, warnings: ['pause_timeout:7'] });
    expect(done.actions.filter((action) => /pause/.test(action))).toEqual(['pause shop-db-1', 'unpause shop-db-1']);
  });

  it('reports a container that was replaced or resumed meanwhile', () => {
    whilePaused('rm "$FAKE/docker/c/db1"');
    expect(backup().warnings).toEqual(['pause_interrupted:shop-db-1']);

    host.set(database());
    whilePaused(
      'sed "s/^name=.*/name=second/; s/^paused=.*/paused=false/" "$FAKE/docker/c/db1" > "$FAKE/docker/c/db2"',
    );
    expect(backup().warnings).toEqual(['pause_interrupted:second']);
  });

  it('does not pause without room for the copy', () => {
    host.write('df', '100000000000 5000000000\n');
    const done = backup();

    // A twentieth of the disk stays free.
    expect(done).toMatchObject({ code: 0, actions: ['copy files'], paused: null });
    expect(done.warnings).toEqual([expect.stringMatching(/^pause_no_space:\d+$/)]);
  });

  it('does not pause when nothing would end the pause', () => {
    host.write('no-systemd', '');
    const done = backup();

    expect(done).toMatchObject({ code: 0, warnings: ['pause_failed:'] });
    expect(done.actions).toEqual(['watch', 'copy files']);
  });

  it('resumes and copies the usual way when the copy fails', () => {
    whilePaused('echo 23 > "$FAKE/rsync-code"');
    const done = backup();

    expect(done).toMatchObject({ code: 0, warnings: ['pause_failed:'] });
    expect(done.actions.slice(-3)).toEqual(['copy', 'unpause shop-db-1', 'copy files']);
  });

  it('copies files again that were rewritten while they were read', () => {
    const firstRound = (error: string) =>
      hook(
        'on-rsync',
        `rm -f "$FAKE/rsync-code"; [ "$(grep -c ^rsync "$FAKE/actions")" = 1 ] || exit 0
echo 23 > "$FAKE/rsync-code"; echo "${error}" >&2; echo 'rsync error: some files/attrs were not transferred' >&2
rm -f "$FAKE"/var/lib/decabill/backup-manager/copy/*/1/PG_VERSION`,
      );

    firstRound(
      'rsync: [sender] read errors mapping "/PG_VERSION" (in data): No data available (61)'.replace(/"/g, '\\"'),
    );
    // Older than the time in which every change is copied again anyway.
    spawnSync('sleep', ['3.1']);
    const done = host.run(script(30), RUN);

    expect(done.actions.filter((action) => action.startsWith('rsync'))).toEqual(['rsync 1', 'rsync 1', 'rsync 0']);
    expect(parseBackupHostResult(host.report(done.result), RUN).warnings).toEqual([]);

    // Anything else is a failure: it would be missing in the backup.
    rmSync(join(host.root, 'actions'));
    firstRound('rsync: [receiver] rsync_xal_set: lsetxattr failed: Operation not supported (95)');
    expect(backup().warnings).toEqual(['pause_failed:']);
  });

  it('runs nothing that an application put into the name of a file', () => {
    const names = [
      'a[$(touch owned)]',
      '$(touch owned)',
      '`touch owned`',
      ']; touch owned; [',
      '@',
      '*',
      '-rf',
      'a\nb',
    ];

    names.forEach((name) => host.write(`${DATA.slice(1)}/${name}`, name));
    // The first round has to look at every name again.
    hook(
      'on-rsync',
      `rm -f "$FAKE/rsync-code"; [ "$(grep -c ^rsync "$FAKE/actions")" = 1 ] || exit 0
echo 23 > "$FAKE/rsync-code"; echo 'file has vanished: "/x"' >&2; rm -f "$FAKE"/var/lib/decabill/backup-manager/copy/*/1/a*`,
    );
    spawnSync('sleep', ['3.1']);
    const done = host.run(`cd "${host.root}"\n${script(30)}`, RUN);

    expect(parseBackupHostResult(host.report(done.result), RUN).warnings).toEqual([]);
    expect(done.actions).toContain('unpause shop-db-1');
    expect(spawnSync('find', [host.root, '-name', 'owned'], { encoding: 'utf-8' }).stdout).toBe('');
  });

  describe('a container that replaces a folder with a link to one of the server', () => {
    const paths = (path: string) => {
      const done = host.run(
        buildBackupRunScript({
          runId: RUN,
          entireServer: false,
          paths: [host.local(`@${path}`)],
          excludes: [],
          projects: [],
          volumes: [],
          stopContainers: false,
          pauseSeconds: 30,
          createSet: false,
          check: false,
        }),
        RUN,
      );

      return {
        warnings: parseBackupHostResult(host.report(done.result), RUN).warnings,
        actions: done.actions,
      };
    };
    /** The first call of this program is the moment to do it. */
    const swapAt = (program: string, when = '*') =>
      host.write(
        `bin/${program}`,
        `#!/bin/bash
case "$*" in ${when}) if [ ! -e "$FAKE/swapped" ]; then touch "$FAKE/swapped"; mv "$FAKE/srv/app/conf" "$FAKE/away"; ln -s "$FAKE/etc" "$FAKE/srv/app/conf"; fi ;; esac
exec /usr/bin/${program} "$@"
`,
        0o755,
      );

    beforeEach(() => {
      host.set(database({ mounts: ['bind|true||@/srv/app|/app'] }));
      spawnSync('mkdir', ['-p', join(host.root, 'srv/app/conf')]);
      host.write('srv/app/conf/shadow', 'mine');
      host.write('etc/shadow', 'SECRET');
    });

    it('does not get their files into the copy, and the copy still works', () => {
      swapAt('du');
      // Back in time: nobody would notice.
      whilePaused(
        'cp "$FAKE"/var/lib/decabill/backup-manager/copy/*/1/shadow "$FAKE/seen"; rm "$FAKE/srv/app/conf"; mv "$FAKE/away" "$FAKE/srv/app/conf"',
      );
      const done = paths('/srv/app/conf');

      expect(existsSync(join(host.root, 'away'))).toBe(false);
      expect(readFileSync(join(host.root, 'seen'), 'utf-8')).toBe('mine');
      expect(done.warnings).toEqual([]);
      expect(done.actions).toContain('shown 1|/srv/app/conf');
    });

    it('is noticed when it was faster than the first look, and the folder is not copied', () => {
      swapAt('stat', '-f*-c*');
      const done = paths('/srv/app/conf');

      expect(existsSync(join(host.root, 'away'))).toBe(true);
      expect(done.warnings.map((warning) => warning.replace(host.root, ''))).toEqual([
        'pause_not_covered:/srv/app/conf',
      ]);
      expect(done.actions.filter((action) => /^(rsync|shown|pause)/.test(action))).toEqual([]);
    });

    it('says so when a single file was gone right before its size was asked for', () => {
      host.write('srv/app/conf/one', 'mine');
      host.write('bin/du', '#!/bin/bash\nrm -f "$FAKE/srv/app/conf/one"; exec /usr/bin/du "$@"\n', 0o755);
      const done = paths('/srv/app/conf/one');

      expect(done.warnings).toEqual(['pause_failed:']);
    });

    it('cannot make the copy of a single file write to a file of the server', () => {
      host.write('srv/app/one', 'one');
      host.write('victim', 'orig');
      // A link in the first round, content for its target in the second.
      host.write(
        'bin/cp',
        `#!/bin/bash
case "$*" in *--sparse*) echo x >> "$FAKE/cps"
  if [ "$(grep -c x "$FAKE/cps")" = 1 ]; then ln -sfn "$FAKE/victim" "$FAKE/srv/app/one"; else rm "$FAKE/srv/app/one"; echo evil > "$FAKE/srv/app/one"; fi ;;
esac
exec /usr/bin/cp "$@"
`,
        0o755,
      );

      const { warnings } = paths('/srv/app/one');

      expect(readFileSync(join(host.root, 'victim'), 'utf-8')).toBe('orig');
      expect(warnings).toEqual(['pause_failed:']);
    });
  });

  it('sees an error among thousands of harmless messages', () => {
    hook(
      'on-rsync',
      `rm -f "$FAKE/rsync-code"; [ "$(grep -c ^rsync "$FAKE/actions")" = 1 ] || exit 0
echo 23 > "$FAKE/rsync-code"; yes 'rsync: [receiver] rsync_xal_set: lsetxattr failed: Operation not supported (95)' | head -n 50000 >&2`,
    );
    expect(backup().warnings).toEqual(['pause_failed:']);
  });

  it('keeps a container on the list until it is known to run on', () => {
    // Docker does not answer for longer than the script waits; the watcher goes on.
    whilePaused('echo 1000 > "$FAKE/docker-hangs"');
    const done = host.run(script(30), RUN);

    expect(readFileSync(join(host.root, `${RUNS}.paused`), 'utf-8')).toBe('db1\n');
    expect(parseBackupHostResult(host.report(done.result), RUN).warnings).toContain('pause_failed:');
    spawnSync('bash', [join(host.root, `${RUNS}.undo`)], {
      env: { ...process.env, FAKE: host.root, PATH: `${host.root}/bin:${process.env['PATH']}` },
    });
    expect(readFileSync(join(host.root, 'actions'), 'utf-8')).toContain('unpause shop-db-1');
    expect(existsSync(join(host.root, `${RUNS}.paused`))).toBe(false);
  });

  it('reads the data from within the folder only', () => {
    // Without root the daemon cannot be tried here: this is what keeps links from leading out of the folder.
    expect(script(30)).toContain("'use chroot = yes'");
    expect(script(30)).toContain('decabill::data/ "$to/"');
  });

  it('either stops or pauses', () => {
    const input = { stopContainers: true, pauseContainers: true };

    expect(() => normalizeContainerHandling(input, null)).toThrow(BadRequestException);
    expect(normalizeContainerHandling({ stopContainers: false }, null)).toEqual({
      stopContainers: false,
      pauseContainers: false,
      maxPauseSeconds: 60,
    });
    // Callers that do not know the option keep it, and stopping ends it.
    const stored = { pauseContainers: true, maxPauseSeconds: 90 };

    expect(normalizeContainerHandling({ stopContainers: false }, stored)).toMatchObject(stored);
    expect(normalizeContainerHandling({ stopContainers: true }, stored)).toMatchObject({ pauseContainers: false });
  });
});
