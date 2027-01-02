import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { JobRegistry } from './registry.mjs';
import { runJob, STOPPED_EXIT_CODE } from './runner.mjs';

let folder;
let lines;

beforeEach(() => {
  folder = mkdtempSync(join(os.tmpdir(), 'agent-jobs-'));
  lines = [];
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const run = (code, options = {}) =>
  runJob({
    registry: new JobRegistry(folder),
    kind: 'small',
    command: [process.execPath, '-e', code],
    log: (line) => lines.push(line),
    memory: () => 20_000,
    cores: 10,
    checkMs: 20,
    graceMs: 200,
    ...options,
  });

test('returns the exit code and gives the place back', async () => {
  assert.equal(await run('process.exit(3)'), 3);
  assert.equal(await run('0'), 0);
  assert.deepEqual(new JobRegistry(folder).list(), []);
});

test('waits for memory and says so once', async () => {
  let asked = 0;

  assert.equal(
    await run('0', { memory: () => (++asked < 4 ? 3000 + asked : 20_000) }),
    0,
  );
  assert.equal(lines.filter((line) => line.startsWith('waiting')).length, 1);
});

test('stops a job before the memory is used up, and says that no test failed', async () => {
  let asked = 0;
  const marker = join(folder, 'finished');
  const code = `process.on('SIGTERM', () => {}); setTimeout(() => require('fs').writeFileSync(${JSON.stringify(marker)}, ''), 3000)`;

  assert.equal(
    await run(code, { memory: () => (++asked === 1 ? 20_000 : 1000) }),
    STOPPED_EXIT_CODE,
  );
  assert.match(lines.at(-1), /^STOPPED: .* no failed test/);
  assert.equal(existsSync(marker), false);
});

test(
  'reports a command that does not exist',
  { skip: process.platform === 'win32' },
  async () => {
    await assert.rejects(
      run('0', { command: ['no-such-program'] }),
      /spawn no-such-program/,
    );
    assert.deepEqual(new JobRegistry(folder).list(), []);
  },
);
