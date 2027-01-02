import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placesFor, reasonToWait } from './rules.mjs';

const job = (id, kind, state = 'waiting', created = Number(id)) => ({
  id: String(id),
  kind,
  state,
  created,
});
const wait = (waiting, others, availableMb, cores = 10, now = 1000) =>
  reasonToWait(waiting, [waiting, ...others], { availableMb, cores }, now);

test('takes the smaller result of memory and cores', () => {
  assert.equal(placesFor({ memoryMb: 64_000, cores: 4 }).small, 1);
  assert.equal(placesFor({ memoryMb: 20_000, cores: 32 }).small, 2);
  assert.equal(placesFor({ memoryMb: 40_000, cores: 16 }).small, 3);
  assert.equal(placesFor({ memoryMb: 4_000, cores: 16 }).smallNextToHeavy, 0);
});

test('never runs two heavy jobs', () => {
  assert.match(
    wait(job(2, 'heavy'), [job(1, 'heavy', 'running')], 50_000),
    /another heavy job/,
  );
  assert.equal(wait(job(2, 'heavy'), [], 7_000), undefined);
});

test('counts the memory of running jobs as memory of the computer', () => {
  // 15 GB are free, and the running job gives back 1.5 GB: two places.
  assert.equal(
    wait(job(2, 'small'), [job(1, 'small', 'running')], 15_000),
    undefined,
  );
  assert.match(
    wait(job(2, 'small'), [job(1, 'small', 'running')], 9_000),
    /the limit here/,
  );
});

test('runs no small job next to a heavy one on a small computer', () => {
  assert.match(
    wait(job(2, 'small'), [job(1, 'heavy', 'running')], 9_000, 2),
    /heavy job is running/,
  );
  assert.match(
    wait(job(2, 'heavy'), [job(1, 'small', 'running')], 6_100, 2),
    /small job has to end/,
  );
});

test('waits for memory', () => {
  assert.match(wait(job(1, 'heavy'), [], 5_999), /only 5999 MB/);
  assert.match(wait(job(1, 'small'), [], 3_999), /4000 MB are needed/);
});

test('keeps the order, and a heavy job is not overtaken forever', () => {
  assert.match(
    wait(job(2, 'small'), [job(1, 'small')], 20_000),
    /earlier small job/,
  );
  assert.equal(wait(job(2, 'small'), [job(1, 'heavy')], 20_000), undefined);
  assert.match(
    wait(job(2, 'small'), [job(1, 'heavy')], 20_000, 10, 400_000),
    /goes first/,
  );
  assert.match(
    wait(
      job('b', 'small', 'waiting', 1),
      [job('a', 'small', 'waiting', 1)],
      20_000,
    ),
    /earlier/,
  );
});
