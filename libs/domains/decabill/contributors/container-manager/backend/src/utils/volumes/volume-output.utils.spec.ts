import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  parseFoundData,
  parseImageFacts,
  parseVolumeContainers,
  parseVolumeInspection,
  parseVolumeStatus,
} from './volume-output.utils';
import { volumeFingerprint } from './volume-script-values.utils';
import { swarmImagesScript, volumeScriptReason } from './volume-scripts.utils';

describe('volume-output.utils: volume scripts', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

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

describe('volume-output.utils: values of the customer in the output', () => {
  let bin: string;
  const run = (script: string) =>
    spawnSync('sh', ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}` },
    });

  beforeEach(() => (bin = mkdtempSync(join(tmpdir(), 'dcb-echo-'))));

  afterEach(() => rmSync(bin, { recursive: true, force: true }));

  it('an image is read whatever is in its variables', () => {
    const config = JSON.stringify({ Env: ['A=one\ntwo \\c'], Volumes: { '/data': {} } });

    writeFileSync(join(bin, 'config'), config);
    writeFileSync(join(bin, 'docker'), `#!/bin/sh\n[ "$1" = pull ] || cat "${bin}/config"\n`, { mode: 0o755 });
    const facts = parseImageFacts(run(swarmImagesScript(['postgres:16'])).stdout, ['postgres:16']);

    expect(facts.get('postgres:16')?.volumes).toEqual(['/data']);
  });
});
