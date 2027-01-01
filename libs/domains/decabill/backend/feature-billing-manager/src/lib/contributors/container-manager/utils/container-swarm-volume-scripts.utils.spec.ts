import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SWARM_VOLUMES_DIR } from '../constants/container-swarm-volumes.constants';

import { SWARM_VOLUME_GUARD_SCRIPT } from './container-swarm-volume-guard.utils';
import {
  parseFoundData,
  parseImageFacts,
  parseVolumeContainers,
  parseVolumeInspection,
  parseVolumeStatus,
  swarmImagesScript,
  swarmPathsScript,
  swarmServiceSpecScript,
  swarmVolumeAcceptScript,
  swarmVolumeContainersScript,
  swarmVolumeCopyScript,
  swarmVolumeCopyStateScript,
  swarmVolumeCreateScript,
  swarmVolumeDescribeScript,
  swarmVolumeHoldScript,
  swarmVolumeInspectScript,
  swarmVolumeLabelsScript,
  swarmVolumeRepairScript,
  swarmVolumeSearchScript,
  volumeFingerprint,
  volumeScriptReason,
} from './container-swarm-volume-scripts.utils';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const EVIL = `x'; touch /tmp/pwned; $(reboot) "`;
const meta = { id: ID, stack: 'shop', services: ['db', EVIL], volume: EVIL };

function valid(script: string): string {
  const { status, stderr } = spawnSync('sh', ['-n'], { input: script, encoding: 'utf8' });

  return status === 0 ? '' : stderr;
}

describe('volume scripts', () => {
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

  it('refuses ids, sources and paths that are not its own', () => {
    expect(() => swarmVolumeHoldScript('../etc')).toThrow('Invalid volume id');
    expect(() => swarmVolumeCopyScript(ID, 'docker:a;b')).toThrow('Invalid source');
    expect(() => swarmVolumeCopyScript(ID, 'folder:../x')).toThrow('Invalid source');
    expect(() => swarmVolumeCopyScript(ID, 'path')).toThrow('Invalid source');
    expect(() => swarmVolumeCreateScript({ meta, kind: 'bind', path: 'srv', shared: false })).toThrow('Invalid path');
    expect(() => swarmVolumeAcceptScript(meta, -1)).toThrow('Invalid count');
    expect(() => swarmVolumeLabelsScript('node;reboot', [ID], [])).toThrow();
    expect(() => swarmServiceSpecScript('svc;reboot')).toThrow();
    // A name Docker cannot know is not asked for.
    expect(
      swarmVolumeSearchScript([{ name: 'a b', path: null, stack: 's', volume: 'v', users: [] }], []),
    ).not.toContain('a b');
  });

  it('looks for at most 50 volumes with one command', () => {
    const search = { name: 'a', path: null, stack: 's', volume: 'v', users: [] };

    expect(() => swarmVolumeSearchScript(Array(50).fill(search), [])).not.toThrow();
    expect(() => swarmVolumeSearchScript(Array(51).fill(search), [])).toThrow('Too many searches');
  });

  it('lets go of a volume without a name only after its copy was compared', () => {
    const name = 'a'.repeat(64);
    const lines = swarmVolumeCopyScript(ID, `docker:${name}`).split('\n');
    const compared = lines.findIndex((line) => line.includes('$(sums "$S")'));
    const removed = lines.findIndex((line) => line.startsWith(`docker rm decabill-keep-${name} `));

    expect(compared).toBeGreaterThan(0);
    expect(removed).toBeGreaterThan(compared);
    expect(removed).toBeLessThan(lines.findIndex((line) => line.startsWith('else rm -rf')));
    expect(swarmVolumeCopyScript(ID, 'docker:shop_data')).not.toContain('decabill-keep-');
  });

  it('copies again after a failure or for other data, and never counts the copy of other data as done', () => {
    const root = mkdtempSync(join(tmpdir(), 'dcb-copy-'));
    const volume = join(root, ID);
    const state = (source: string) =>
      spawnSync('sh', ['-c', swarmVolumeCopyStateScript(ID, source).replaceAll(SWARM_VOLUMES_DIR, root)], {
        encoding: 'utf8',
      }).stdout.trim();

    try {
      mkdirSync(volume);
      expect(state('docker:one')).toBe('none');
      writeFileSync(join(volume, 'copy'), 'failed\n');
      expect([state('docker:one'), state('docker:one')]).toEqual(['failed', 'none']);
      writeFileSync(join(volume, 'copy'), 'done\n');
      writeFileSync(join(volume, 'copy.from'), 'docker:one');
      expect([state('docker:two'), state('docker:one')]).toEqual(['none', 'done']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const lines = swarmVolumeCopyScript(ID, 'docker:two').split('\n');

    expect(lines.indexOf('[ ! -e "$V/data" ] || mv "$V/data" "$V/data.$(date +%s)"')).toBeGreaterThan(
      lines.indexOf('[ ! -e "$V/meta.json" ] || exit 66'),
    );
  });

  it('reads what the servers answer and ignores the rest', () => {
    const status = parseVolumeStatus(`@@guard\nok\n@@volumes\n${ID} running 12 used free\nnonsense\n`);

    expect([...(status ?? [])]).toEqual([
      [ID, { state: 'running', count: 12, used: true, held: false, restored: null }],
    ]);
    expect(parseVolumeStatus(`@@guard\n@@volumes\n${ID} ready 1 new free\n`)).toBeNull();
    expect(parseVolumeStatus('')).toBeNull();
    expect(
      parseVolumeStatus(`@@guard\nok\n@@volumes\n${ID} ready 1 used free 1798700000 1798600000\n`)?.get(ID)?.restored,
    ).toEqual({ at: 1798700000, backupAt: 1798600000 });
    expect(parseVolumeInspection('motd\nfilled 12 1 \n')).toEqual({
      data: 'filled',
      count: 12,
      users: 1,
      restored: null,
    });
    expect(parseVolumeInspection('filled 12 0 1798700000 0')?.restored).toEqual({ at: 1798700000, backupAt: null });
    expect(parseVolumeContainers(`${ID} abc /shop_db.1.x\n${ID} - /mine\nnoise\n`)).toEqual([
      { volumeId: ID, serviceId: 'abc', name: 'shop_db.1.x' },
      { volumeId: ID, serviceId: '', name: 'mine' },
    ]);
    expect(parseVolumeInspection('error')).toBeNull();
    expect(parseFoundData(`0 docker:shop_data 4096 1\n1 path 10 0\n2 docker:a;b 1 0\n`)).toEqual([
      { index: 0, source: 'docker:shop_data', bytes: 4096, users: 1 },
      { index: 1, source: 'path', bytes: 10, users: 0 },
    ]);
    expect(parseImageFacts('garbage', ['a']).size).toBe(0);
    expect([61, 62, 63, 64, 65, 66, 67, 68, 69, 1].map(volumeScriptReason)).toEqual([
      'path_missing',
      'name_taken',
      'guard_missing',
      'copy_in_use',
      'no_space',
      'copy_failed',
      'restoring',
      'folder_empty',
      'folder_missing',
      null,
    ]);
    expect(volumeFingerprint('a', 'bc')).not.toBe(volumeFingerprint('ab', 'c'));
  });
});

describe('values of the customer in the output', () => {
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

  it('an image is read whatever is in its variables', () => {
    const config = JSON.stringify({ Env: ['A=one\ntwo \\c'], Volumes: { '/data': {} } });

    writeFileSync(join(bin, 'config'), config);
    writeFileSync(join(bin, 'docker'), `#!/bin/sh\n[ "$1" = pull ] || cat "${bin}/config"\n`, { mode: 0o755 });
    const facts = parseImageFacts(run(swarmImagesScript(['postgres:16'])).stdout, ['postgres:16']);

    expect(facts.get('postgres:16')?.volumes).toEqual(['/data']);
  });
});

describe('volume scripts at work', () => {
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

  it('stay small however many volumes a swarm has', () => {
    const search = { path: null, stack: 'shop', users: [{ service: 'shop_db', target: `/${'t'.repeat(200)}` }] };
    const known = Array.from({ length: 1000 }, () => ID);
    const script = swarmVolumeSearchScript(
      Array.from({ length: 50 }, (_, index) => ({ ...search, name: null, volume: `v${index}` })),
      known,
    );

    // One argument of a command: 128 KiB.
    expect(script.length).toBeLessThan(100_000);
    expect(valid(script)).toBe('');
  });

  it('find data by name, and do not offer volumes of the swarm itself', () => {
    const other = ID.replace('0f8f', '1f8f');
    const search = [{ name: 'shop_data', path: null, stack: 'shop', volume: 'data', users: [] }];

    for (const id of [ID, other]) {
      mkdirSync(join(root, id, 'data'), { recursive: true });
      writeFileSync(join(root, id, 'data', 'v'), 'known');
      writeFileSync(join(root, id, 'meta.json'), volumeFingerprint('shop', 'data'));
    }

    const docker = `case "$*" in 'volume inspect'*) echo ${root}/${ID}/data ;; esac`;

    expect(parseFoundData(run(swarmVolumeSearchScript(search, [ID]), docker).stdout)).toMatchObject([
      { source: 'docker:shop_data' },
      { source: `folder:${other}` },
    ]);
  });

  it('find the volume without a name of a container, and keep it', () => {
    const name = 'ab'.repeat(32);
    const search = [
      { name: null, path: null, stack: 'shop', volume: 'v', users: [{ service: 'shop_db', target: '/my data' }] },
    ];

    writeFileSync(join(volume, 'data', 'v'), 'known');

    const docker = `case "$*" in
      'ps -aq'*) echo c1 ;;
      'inspect -f {{range'*) echo "${'cd'.repeat(32)} /other"; echo "${name} /my data" ;;
      'volume inspect'*) echo ${volume}/data ;;
      'inspect -f {{.Image}}'*) echo img ;;
      'inspect decabill-keep-'*) exit 1 ;;
      'create '*) echo "$*" > ${root}/kept ;;
    esac`;

    expect(parseFoundData(run(swarmVolumeSearchScript(search, []), docker).stdout)).toMatchObject([
      { index: 0, source: `docker:${name}` },
    ]);
    expect(readFileSync(join(root, 'kept'), 'utf8').trim()).toBe(
      `create --name decabill-keep-${name} --network none -v ${name}:/my data img true`,
    );
  });
});

/** The program of the servers itself, without Docker: the state of its folder decides. */
describe('guard', () => {
  let root: string;
  let volume: string;
  const guard = (command: string) =>
    spawnSync('sh', ['-s', command], {
      input: SWARM_VOLUME_GUARD_SCRIPT.replaceAll(SWARM_VOLUMES_DIR, root).replaceAll(
        '/var/run/docker.pid',
        join(root, 'none.pid'),
      ),
      encoding: 'utf8',
    }).stdout;
  const opened = () => readdirSync(volume).includes('mount');
  const blocked = () =>
    existsSync(join(volume, 'blocked')) ? readFileSync(join(volume, 'blocked'), 'utf8').trim() : null;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dcb-guard-'));
    volume = join(root, ID);
    mkdirSync(join(volume, 'data'), { recursive: true });
    writeFileSync(join(volume, 'meta.json'), '{}');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('opens a new empty volume once, and never again after it was used', () => {
    guard('check');
    expect(opened()).toBe(true);
    writeFileSync(join(volume, 'data', 'v'), 'known');
    guard('check');
    expect(existsSync(join(volume, 'used'))).toBe(true);

    unlinkSync(join(volume, 'data', 'v'));
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'empty']);
    expect(guard('status')).toContain(`${ID} empty 0 used free`);

    writeFileSync(join(volume, 'data', 'v'), 'known');
    guard('check');
    expect([opened(), blocked()]).toEqual([true, null]);
  });

  it('locks a volume whose folder is gone, is being restored or is held', () => {
    rmSync(join(volume, 'data'), { recursive: true });
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'missing']);

    // Without the mark of a restore: seen, but the mark stays its own business.
    unlinkSync(join(volume, 'blocked'));
    mkdirSync(join(volume, 'restoring'));
    guard('check');
    expect([opened(), blocked()]).toEqual([false, null]);
    expect(guard('status')).toContain(`${ID} restoring 0 new free`);

    mkdirSync(join(volume, 'data'));
    writeFileSync(join(volume, 'data', 'v'), 'known');
    writeFileSync(join(volume, 'hold'), 'outdated\n');
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'outdated']);
    expect(guard('status')).toContain(`${ID} outdated 0 new held`);
  });

  it('leaves a restore alone from its first mark to its last', () => {
    const file = join(root, 'settings.conf');

    writeFileSync(file, 'known');
    rmSync(join(volume, 'data'), { recursive: true });
    symlinkSync(file, join(volume, 'data'));
    writeFileSync(join(volume, 'count'), '1767225600\n');
    guard('check');
    expect(opened()).toBe(true);

    // The data is still in its place: the mark alone counts.
    writeFileSync(join(volume, 'new'), '');
    writeFileSync(join(volume, 'blocked.before'), 'empty\n');
    writeFileSync(join(volume, 'blocked'), 'restoring\n');
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'restoring']);

    // Moved aside: a link to a file.
    renameSync(join(volume, 'data'), join(volume, 'restoring'));
    guard('check');
    expect(blocked()).toBe('restoring');
    unlinkSync(file);
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'restoring']);

    // Data and mark, also with a lock of its own: still not over.
    writeFileSync(file, 'known');
    renameSync(join(volume, 'restoring'), join(volume, 'data'));
    writeFileSync(join(volume, 'hold'), 'outdated\n');
    guard('check');
    expect([opened(), blocked()]).toEqual([false, 'restoring']);

    for (const name of ['blocked', 'blocked.before', 'new', 'hold']) unlinkSync(join(volume, name));

    guard('check');
    expect([opened(), blocked()]).toEqual([true, null]);
    expect(guard('status')).toContain(`${ID} ready 1767225600 used free`);
  });

  it('locks everything when it ends, and ignores folders without a description', () => {
    guard('check');
    guard('disarm');
    expect(opened()).toBe(false);
    unlinkSync(join(volume, 'meta.json'));
    guard('check');
    expect(opened()).toBe(false);
    expect(guard('status')).toBe('');
  });
});
