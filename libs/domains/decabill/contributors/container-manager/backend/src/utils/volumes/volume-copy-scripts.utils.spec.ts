import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';

import {
  swarmVolumeCopyScript,
  swarmVolumeCopyStateScript,
  swarmVolumeSearchScript,
} from './volume-copy-scripts.utils';
import { parseFoundData } from './volume-output.utils';
import { volumeFingerprint } from './volume-script-values.utils';

describe('volume-copy-scripts.utils: volume scripts', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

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
});

describe('volume-copy-scripts.utils: volume scripts at work', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

  function valid(script: string): string {
    const { status, stderr } = spawnSync('sh', ['-n'], { input: script, encoding: 'utf8' });

    return status === 0 ? '' : stderr;
  }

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
