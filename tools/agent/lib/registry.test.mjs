import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { JobRegistry } from './registry.mjs';

let folder;

beforeEach(() => {
  folder = mkdtempSync(join(os.tmpdir(), 'agent-jobs-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const old = new Date(Date.now() - 3_600_000);

test('lists running jobs and frees the places of ended ones', () => {
  const registry = new JobRegistry(folder, { alive: (pid) => pid !== 2 });

  registry.save({ id: 'a', pid: 1 });
  registry.save({ id: 'b', pid: 2 });
  registry.save({ id: 'c', pid: 3 });
  utimesSync(registry.fileOf({ id: 'c' }), old, old);
  writeFileSync(join(folder, 'broken.json'), '{');
  assert.deepEqual(registry.list(), [{ id: 'a', pid: 1 }]);

  registry.remove({ id: 'a' });
  assert.deepEqual(registry.list(), []);
});

test('a sign of life keeps a job and brings back a lost file', () => {
  const registry = new JobRegistry(folder, { alive: () => true });

  registry.save({ id: 'a', pid: 1 });
  utimesSync(registry.fileOf({ id: 'a' }), old, old);
  registry.touch({ id: 'a', pid: 1 });
  registry.touch({ id: 'b', pid: 1 });
  assert.equal(registry.list().length, 2);
});

test('knows whether a process runs', () => {
  const registry = new JobRegistry(folder);

  registry.save({ id: 'me', pid: process.pid });
  registry.save({ id: 'gone', pid: 2 ** 30 });
  assert.deepEqual(registry.list(), [{ id: 'me', pid: process.pid }]);
});

test('lets only one in at a time and gives the lock back after an error', async () => {
  const registry = new JobRegistry(folder);

  await assert.rejects(
    registry.exclusive(() => {
      throw new Error('planned');
    }),
    /planned/,
  );

  let value = 0;

  await Promise.all(
    Array.from({ length: 10 }, () =>
      registry.exclusive(() => {
        value += 1;
      }),
    ),
  );
  assert.equal(value, 10);
});

test('removes the lock of a crashed process', async () => {
  const registry = new JobRegistry(folder);

  mkdirSync(registry.lock);
  utimesSync(registry.lock, old, old);
  assert.equal(await registry.exclusive(() => 'in'), 'in');
});
