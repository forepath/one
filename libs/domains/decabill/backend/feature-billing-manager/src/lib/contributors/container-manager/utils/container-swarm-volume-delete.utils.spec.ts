import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SWARM_VOLUMES_DIR } from '../constants/container-swarm-volumes.constants';

import {
  swarmVolumeDeleteScript,
  swarmVolumeDeletionScript,
  swarmVolumeServicesScript,
  volumeKeptReason,
} from './container-swarm-volume-scripts.utils';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

/** Runs the real script in a folder of its own; only Docker is not real. */
describe('swarmVolumeDeleteScript', () => {
  let root: string;
  let volumes: string;
  let volume: string;
  const NAME = `dcb_${ID.replaceAll('-', '')}`;
  /** `state`: status, `task` or `-`, name of the container; `mount`: name (or `-`) and source of its volume. */
  const docker = (state: string, mount = `${NAME} /var/lib/docker/volumes/${NAME}/_data`, device = '') =>
    writeFileSync(
      join(root, 'docker'),
      `#!/bin/sh\ncase "$1 $2" in inspect*|'volume inspect') [ "$(printf '%s' "$*" | wc -l)" = 0 ] || exit 1 ;; esac\ncase "$1 $2" in 'ps -aq') ${state ? 'echo c1' : ':'} ;; 'ps '*) ;; 'inspect '*) echo '${state} ${mount}' ;; 'volume ls') echo other ;; 'volume inspect') case "$*" in *Driver*) echo "local ${volume}/mount" ;; *.Name*) echo "other ${device}" ;; esac ;; 'volume rm') echo "$3" >> "${root}/removed" ;; esac\n`,
      { mode: 0o755 },
    );
  const run = (remove: boolean, script = swarmVolumeDeleteScript(ID, remove)) => {
    const { status, stdout, stderr } = spawnSync(
      'sh',
      [
        '-c',
        script
          .replaceAll(SWARM_VOLUMES_DIR, volumes)
          .replaceAll('/run/decabill-backup.lock', join(root, 'backup.lock')),
      ],
      { encoding: 'utf8', env: { ...process.env, PATH: `${root}:${process.env['PATH']}` } },
    );

    expect(stderr).toBe('');

    return { code: status ?? -1, output: stdout.trim() };
  };

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'dcb-delete-')));
    volumes = join(root, 'volumes');
    volume = join(volumes, ID);
    mkdirSync(join(volume, 'data', 'sub'), { recursive: true });
    writeFileSync(join(volume, 'data', 'sub', 'v'), 'known');
    writeFileSync(join(volume, 'count'), '7\n');
    symlinkSync('data', join(volume, 'mount'));
    mkdirSync(join(volumes, 'other'));
    docker('');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('first only looks, then deletes the folder and the Docker volume', () => {
    const { code, output } = run(false);

    expect(code).toBe(0);
    expect(Number(output)).toBeGreaterThan(1_700_000_000);
    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
    expect(run(true)).toEqual({ code: 0, output: '' });
    expect(readdirSync(volumes)).toEqual(['other']);
    expect(readFileSync(join(root, 'removed'), 'utf8').trim()).toBe(`dcb_${ID.replaceAll('-', '')}`);
    // Gone already: nothing left to do.
    expect(run(true).code).toBe(0);
  });

  it('never follows a link: neither to a path of the customer nor within the data', () => {
    const outside = join(root, 'customer');

    mkdirSync(outside);
    writeFileSync(join(outside, 'v'), 'known');
    symlinkSync(outside, join(volume, 'data', 'sub', 'link'));
    expect(run(true).code).toBe(0);

    mkdirSync(volume);
    symlinkSync(outside, join(volume, 'data'));
    expect(run(true).code).toBe(0);
    expect(existsSync(volume)).toBe(false);

    // The folder itself, or the one above it, is a link.
    symlinkSync(outside, volume);
    expect(volumeKeptReason(run(true).code)).toBe('outside');
    rmSync(volumes, { recursive: true });
    mkdirSync(join(outside, ID));
    symlinkSync(outside, volumes);
    expect(volumeKeptReason(run(true).code)).toBe('outside');
    expect(readdirSync(outside).sort()).toEqual([ID, 'v']);
  });

  it('keeps the data while a container may use it', () => {
    for (const state of ['running', 'paused', 'restarting']) {
      docker(`${state} task /shop_db.1.x`);
      expect(run(true)).toEqual({ code: 64, output: 'shop_db.1.x' });
    }

    // Started by hand: can be started again.
    docker('exited - /mine');
    expect(run(true)).toEqual({ code: 64, output: 'mine' });
    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
    docker('exited task /shop_db.1.x');
    expect(run(true).code).toBe(0);
  });

  it('keeps the data when Docker cannot say what its containers use', () => {
    docker('running - /app');
    writeFileSync(
      join(root, 'docker'),
      readFileSync(join(root, 'docker'), 'utf8').replace('#!/bin/sh', '#!/bin/sh\n[ "$1" != inspect ] || exit 1'),
    );

    const start = Date.now();

    expect(volumeKeptReason(run(true).code)).toBe('unclear');
    // Tried again, not at once.
    expect(Date.now() - start).toBeGreaterThan(1900);
    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
  });

  it('keeps the data while a container has it by its path, in whatever way', () => {
    const link = join(root, 'my-link');

    symlinkSync(join(volume, 'data'), link);

    for (const [mount, device] of [
      [`- ${volume}`],
      [`- ${volume}/data`],
      [`- ${volume}/data/sub`],
      [`- ${link}`],
      ['other /var/lib/docker/volumes/other/_data', `${volume}/data`],
      ['other /var/lib/docker/volumes/other/_data', link],
    ]) {
      docker('running - /rescue', mount, device);
      expect(run(false)).toEqual({ code: 64, output: 'rescue' });
      expect(run(true)).toEqual({ code: 64, output: 'rescue' });
    }

    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
    // Another volume whose path only starts the same, and a folder next to it.
    docker('running - /neighbour', `- ${volume}0/data`, `${volumes}/other`);
    expect(run(true).code).toBe(0);
  });

  it('reads every volume, whatever is in the paths of the others', () => {
    writeFileSync(
      join(root, 'docker'),
      `#!/bin/sh\ncase "$1 $2" in 'ps -aq') echo c1 ;; 'inspect '*) echo 'running - /app mine /x' ;; 'volume ls') echo odd; echo mine ;; 'volume inspect') case "$*" in *Driver*) ;; *.Name*) printf '%s\\n' 'odd /srv/\\c' 'mine ${volume}/data' ;; esac ;; esac\n`,
      { mode: 0o755 },
    );
    expect(run(true)).toEqual({ code: 64, output: 'app' });
    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
  });

  it('deletes nothing on another file system where the server can tell', () => {
    writeFileSync(
      join(root, 'rm'),
      `#!/bin/sh\necho "$*" >> "${root}/rm.log"\ncase "$*" in *one-file-system*) [ ! -e "${root}/old" ] || exit 1 ;; esac\nexec /bin/rm "$@"\n`,
      { mode: 0o755 },
    );
    expect(run(true).code).toBe(0);
    expect(readFileSync(join(root, 'rm.log'), 'utf8')).toMatch(/^-rf --one-file-system -- \S+\.deleted-/m);

    // One that does not know the option deletes without it.
    writeFileSync(join(root, 'old'), '');
    writeFileSync(join(root, 'rm.log'), '');
    mkdirSync(join(volume, 'data'), { recursive: true });
    expect(run(true).code).toBe(0);
    expect(existsSync(volume)).toBe(false);
    expect(readFileSync(join(root, 'rm.log'), 'utf8')).toMatch(/^-rf -- \S+\.deleted-/m);
  });

  it('finds a service that has the folder itself, or anything in it', () => {
    const spec = (source: string) => `[{"Type":"bind","Source":"${source}","Target":"/d"}]`;

    for (const [source, found] of [
      [volume, true],
      [`${volume}/data`, true],
      [NAME, true],
      [`${volume}0`, false],
    ] as const) {
      writeFileSync(
        join(root, 'docker'),
        `#!/bin/sh\ncase "$2" in ls) echo s1 ;; *) echo 'by_hand ${spec(source)}' ;; esac\n`,
        { mode: 0o755 },
      );
      expect(run(false, swarmVolumeServicesScript(ID)).output).toBe(found ? 'by_hand' : '');
    }
  });

  it('puts the folder back when a container was faster', () => {
    docker('created task /shop_db.1.x');
    // Runs from the second look on.
    writeFileSync(
      join(root, 'docker'),
      readFileSync(join(root, 'docker'), 'utf8').replace(
        "'inspect '*) echo 'created",
        `'inspect '*) [ ! -e "${root}/seen" ] || { echo 'running task /shop_db.1.x ${NAME} /x'; exit 0; }; : > "${root}/seen"; echo 'created`,
      ),
      { mode: 0o755 },
    );
    expect(run(true)).toEqual({ code: 64, output: 'shop_db.1.x' });
    expect(readFileSync(join(volume, 'data', 'sub', 'v'), 'utf8')).toBe('known');
    expect(readdirSync(volumes).sort()).toEqual([ID, 'other']);
  });

  /** Docker starts to report the container with the second look; `then`: what happens right before. */
  const usedLater = (container: string, device = '', then = ':') => {
    docker(container, 'other /x', device);
    writeFileSync(
      join(root, 'docker'),
      readFileSync(join(root, 'docker'), 'utf8').replace(
        "'ps -aq') echo c1",
        `'ps -aq') [ -e "${root}/seen" ] || { : > "${root}/seen"; exit 0; }; ${then}; echo c1`,
      ),
      { mode: 0o755 },
    );
  };

  it('recognises a link to the folder also when the folder has its other name', () => {
    symlinkSync(join(volume, 'data'), join(root, 'my-link'));
    usedLater('running - /rescue', join(root, 'my-link'));
    expect(run(true)).toEqual({ code: 64, output: 'rescue' });
    expect(readFileSync(join(volume, 'data', 'sub', 'v'), 'utf8')).toBe('known');
  });

  it('never moves the data into a folder that was made again meanwhile, and names where it is', () => {
    usedLater('running - /rescue', `${volume}/data`, `mkdir -p "${volume}/data"`);
    const { code, output } = run(true);

    expect(volumeKeptReason(code)).toBe('set_aside');
    expect(readFileSync(join(output.split('\n').pop() as string, 'data', 'sub', 'v'), 'utf8')).toBe('known');
    expect(readdirSync(volume)).toEqual(['data']);
    expect(readdirSync(join(volume, 'data'))).toEqual([]);
  });

  describe('something is mounted', () => {
    /** `after`: the look at the mounts from which on it is there. */
    const mountedAt = (path: string, after: number) =>
      writeFileSync(
        join(root, 'awk'),
        `#!/bin/sh\ncase "$*" in *mountinfo*) echo x >> "${root}/looks"; [ $(wc -l < "${root}/looks") -lt ${after} ] || { P=$(echo ${path}); echo "1 1 8:1 /srv $P/data rw" > "${root}/mounts"; exec /usr/bin/awk "$1" "$2" "$3" "${root}/mounts"; } ;; esac\nexec /usr/bin/awk "$@"\n`,
        { mode: 0o755 },
      );

    it('in what an earlier deletion left: the folder keeps its name', () => {
      mkdirSync(join(volumes, `.deleted-${ID}.1`));
      mountedAt(`${volumes}/.deleted-${ID}.1`, 1);

      for (const remove of [false, true]) expect(volumeKeptReason(run(remove).code)).toBe('outside');

      expect(readFileSync(join(volume, 'data', 'sub', 'v'), 'utf8')).toBe('known');
      expect(readdirSync(volumes).filter((name) => name.startsWith('.deleted-'))).toEqual([`.deleted-${ID}.1`]);
    });

    it('in the folder with its other name: it goes back', () => {
      mountedAt(`${volumes}/.deleted-*`, 3);
      expect(volumeKeptReason(run(true).code)).toBe('outside');
      expect(readFileSync(join(volume, 'data', 'sub', 'v'), 'utf8')).toBe('known');
      expect(readdirSync(volumes).sort()).toEqual([ID, 'other']);
    });

    it('right before the deletion, now or in the background: nothing is deleted', () => {
      mountedAt(`${volumes}/.deleted-*`, 4);
      expect(volumeKeptReason(run(true).code)).toBe('outside');
      const [rest] = readdirSync(volumes).filter((name) => name.startsWith('.deleted-'));

      expect(volumeKeptReason(run(true, swarmVolumeDeletionScript(ID)).code)).toBe('outside');
      expect(readFileSync(join(volumes, rest as string, 'data', 'sub', 'v'), 'utf8')).toBe('known');
      rmSync(join(root, 'awk'));
      expect(run(true, swarmVolumeDeletionScript(ID)).code).toBe(0);
    });
  });

  it('waits for a restore, also one that is prepared or was interrupted', () => {
    for (const mark of ['restoring', 'locked']) {
      writeFileSync(join(volume, mark), '');
      expect(volumeKeptReason(run(true).code)).toBe('restoring');
      rmSync(join(volume, mark));
    }

    writeFileSync(join(volume, 'blocked'), 'restoring\n');
    expect(volumeKeptReason(run(true).code)).toBe('restoring');
    writeFileSync(join(volume, 'blocked'), 'outdated\n');
    expect(run(true).code).toBe(0);
  });

  it('waits for a backup or restore that runs on the server', async () => {
    const lock = join(root, 'backup.lock');

    writeFileSync(lock, '');
    const backup = spawn('flock', [lock, 'sh', '-c', `: > ${root}/runs; exec sleep 20`]);

    while (!existsSync(join(root, 'runs'))) await new Promise((resolve) => setTimeout(resolve, 20));

    expect(volumeKeptReason(run(true).code)).toBe('backup');
    expect(volumeKeptReason(run(false).code)).toBe('backup');
    expect(existsSync(join(volume, 'data', 'sub', 'v'))).toBe(true);
    const ended = new Promise((resolve) => backup.on('close', resolve));

    // `sleep` holds the lock as well.
    spawnSync('pkill', ['-P', String(backup.pid)]);
    await ended;
    expect(run(true).code).toBe(0);
    expect(existsSync(volume)).toBe(false);
  });

  it('goes on with a large folder later, and leaves a new one of the same volume alone', () => {
    const rest = join(volumes, `.deleted-${ID}.1`);

    mkdirSync(join(rest, 'data'), { recursive: true });
    expect(run(true, swarmVolumeDeletionScript(ID))).toEqual({ code: 0, output: '' });
    expect(readdirSync(volumes).sort()).toEqual([ID, 'other']);
    expect(run(true, swarmVolumeDeletionScript(ID)).code).toBe(0);
    expect(() => swarmVolumeDeletionScript('../x')).toThrow();
  });

  it('tells once that a deletion in the background failed, instead of silently starting over', () => {
    mkdirSync(join(volumes, `.deleted-${ID}.1`));
    writeFileSync(join(volumes, `.failed-${ID}`), '');

    expect(run(true, swarmVolumeDeletionScript(ID)).code).toBe(1);
    expect(readdirSync(volumes).filter((name) => name.startsWith('.'))).toEqual([`.deleted-${ID}.1`]);
    // Asked for again: it is tried again.
    writeFileSync(join(volumes, `.failed-${ID}`), '');
    expect(run(true).code).toBe(0);
    expect(readdirSync(volumes)).toEqual(['other']);
  });

  it('knows nothing without Docker', () => {
    writeFileSync(join(root, 'docker'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    expect(volumeKeptReason(run(true).code)).toBe('unreachable');
    expect(existsSync(volume)).toBe(true);
    expect(() => swarmVolumeDeleteScript('../x', true)).toThrow();
    expect(() => swarmVolumeServicesScript('../x')).toThrow();
  });
});
