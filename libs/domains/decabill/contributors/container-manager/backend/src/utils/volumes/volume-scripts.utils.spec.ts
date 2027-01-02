import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import { SWARM_VOLUME_GUARD_SCRIPT } from '../../constants/swarm-volume-guard.constants';

import { swarmVolumeCopyScript, swarmVolumeSearchScript } from './volume-copy-scripts.utils';
import { swarmVolumeDeleteScript } from './volume-deletion-scripts.utils';
import { parseVolumeInspection } from './volume-output.utils';
import {
  swarmImagesScript,
  swarmPathsScript,
  swarmVolumeAcceptScript,
  swarmVolumeContainersScript,
  swarmVolumeCreateScript,
  swarmVolumeDescribeScript,
  swarmVolumeHoldScript,
  swarmVolumeInspectScript,
  swarmVolumeRepairScript,
  swarmVolumeServicesScript,
} from './volume-scripts.utils';

describe('volume-scripts.utils: swarmVolumeDeleteScript', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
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
});

describe('volume-scripts.utils: volume scripts', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const EVIL = `x'; touch /tmp/pwned; $(reboot) "`;
  const meta = { id: ID, stack: 'shop', services: ['db', EVIL], volume: EVIL };

  function valid(script: string): string {
    const { status, stderr } = spawnSync('sh', ['-n'], { input: script, encoding: 'utf8' });

    return status === 0 ? '' : stderr;
  }

  const scripts: Record<string, string> = {
    create: swarmVolumeCreateScript({ meta, kind: 'volume', path: null, shared: false }),
    createFresh: swarmVolumeCreateScript({
      meta,
      kind: 'volume',
      path: null,
      shared: false,
      startEmpty: true,
      fresh: true,
      count: 9,
    }),
    createBind: swarmVolumeCreateScript({ meta, kind: 'bind', path: `/srv/${EVIL}`, shared: true }),
    paths: swarmPathsScript([`/srv/${EVIL}`]),
    repair: swarmVolumeRepairScript(),
    describe: swarmVolumeDescribeScript([{ meta, kind: 'bind', shared: true }]),
    hold: swarmVolumeHoldScript(ID),
    accept: swarmVolumeAcceptScript(meta, 7),
    inspect: swarmVolumeInspectScript(ID),
    containers: swarmVolumeContainersScript([ID]),
    search: swarmVolumeSearchScript(
      [
        { name: 'shop_data', path: null, stack: 'shop', volume: EVIL, users: [] },
        { name: null, path: `/srv/${EVIL}`, stack: 'shop', volume: 'x', users: [] },
        { name: null, path: null, stack: 'shop', volume: 'y', users: [{ service: 'shop_db', target: `/${EVIL}` }] },
        { name: null, path: null, stack: 'shop', volume: 'z', users: [{ service: EVIL, target: '/z' }] },
      ],
      [ID],
    ),
    copy: swarmVolumeCopyScript(ID, 'docker:shop_data'),
    images: swarmImagesScript(['postgres:16', EVIL]),
    guard: SWARM_VOLUME_GUARD_SCRIPT,
  };

  it.each(Object.keys(scripts))('%s is valid sh and quotes what the customer wrote', (name) => {
    const script = scripts[name] as string;

    expect(valid(script)).toBe('');
    // Inside single quotes only: every quote of the customer is closed and escaped.
    expect(script).not.toContain(EVIL);
  });
});

describe('volume-scripts.utils: values of the customer in the output', () => {
  let bin: string;
  const run = (script: string) =>
    spawnSync('sh', ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}` },
    });

  beforeEach(() => (bin = mkdtempSync(join(tmpdir(), 'dcb-echo-'))));

  afterEach(() => rmSync(bin, { recursive: true, force: true }));

  it('a path that is missing is named as it is', () => {
    expect(run(swarmPathsScript(['/srv/a\\cb\\n']))).toMatchObject({ status: 61, stdout: '/srv/a\\cb\\n\n' });
  });
});

describe('volume-scripts.utils: volume scripts at work', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
  let root: string;
  let volume: string;
  /** Runs a script in the folder of the test, with a Docker that behaves as told. */
  const run = (script: string, docker = 'exit 0') => {
    writeFileSync(join(root, 'docker'), `#!/bin/sh\n${docker}\n`, { mode: 0o755 });

    return spawnSync('sh', ['-c', script.replaceAll(SWARM_VOLUMES_DIR, root)], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${root}:${process.env['PATH']}` },
    });
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dcb-scripts-'));
    volume = join(root, ID);
    mkdirSync(join(volume, 'data'), { recursive: true });
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('never call a volume unused when Docker does not answer', () => {
    expect(parseVolumeInspection(run(swarmVolumeInspectScript(ID)).stdout)).toMatchObject({ users: 0 });

    const silent = 'echo "Cannot connect to the Docker daemon" >&2; exit 1';

    expect(parseVolumeInspection(run(swarmVolumeInspectScript(ID), silent).stdout)).toBeNull();
    expect(run(swarmVolumeContainersScript([ID]), silent).status).not.toBe(0);
  });
});
