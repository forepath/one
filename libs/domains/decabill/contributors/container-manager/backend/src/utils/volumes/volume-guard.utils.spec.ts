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

import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import { SWARM_VOLUME_GUARD_SCRIPT } from '../../constants/swarm-volume-guard.constants';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('volume-guard.utils', () => {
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
