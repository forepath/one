import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { Journal } from './journal.mjs';
import { State } from './state.mjs';

const createState = () => new State(mkdtempSync(join(tmpdir(), 'e2e-')));

test('removes the newest entry first, also in another process', async () => {
  const state = createState();
  const removed = [];

  for (const id of ['user', 'customer', 'offer'])
    new Journal(state).add({ id });

  assert.deepEqual(
    await new Journal(state).cleanUp(({ id }) => removed.push(id)),
    [],
  );
  assert.deepEqual(removed, ['offer', 'customer', 'user']);
  assert.deepEqual(new Journal(state).list(), []);
});

test('tries again what was still in use, and keeps and reports what stays', async () => {
  const journal = new Journal(createState());
  let attempts = 0;

  journal.add({ id: 'kept' });
  journal.add({ id: 'in use' });

  const failed = await journal.cleanUp(({ id }) => {
    if (id === 'kept' || (attempts += 1) === 1) throw new Error('not possible');
  });

  assert.deepEqual(failed, [{ id: 'kept', error: 'not possible' }]);
  assert.deepEqual(journal.list(), [{ id: 'kept' }]);
});

test('only the own user may read the files', () => {
  const state = createState();

  state.write('sessions.json', { token: 'secret' });

  assert.equal(statSync(state.path('sessions.json')).mode & 0o777, 0o600);
});
