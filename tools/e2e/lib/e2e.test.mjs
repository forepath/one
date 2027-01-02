import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { E2e } from './e2e.mjs';

function createE2e(answers = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'e2e-'));
  const calls = [];
  const sessions = {
    use: async (name) => ({ name }),
    api: () => ({
      call: async (method, path) => {
        calls.push(`${method} ${path}`);

        const answer = answers[`${method} ${path}`] ?? {};

        if (answer instanceof Error) throw answer;

        return { status: 200, body: answer };
      },
    }),
    remove: async ({ id }) => calls.push(`remove ${id}`),
  };

  return {
    e2e: new E2e(folder, {
      sessions,
      browser: { stop: async () => calls.push('stop') },
    }),
    calls,
    folder,
  };
}

test('deletes what it created, before the user, and accepts that something is gone', async () => {
  const gone = Object.assign(new Error('gone'), { status: 404 });
  const { e2e, calls } = createE2e({
    'POST /offers': { id: '7' },
    'POST /drafts': { id: '8' },
    'DELETE /drafts/8': gone,
  });

  e2e.journal.add({ kind: 'user', id: 'jane' });
  await e2e.create('s', '/offers', {});
  await e2e.create('s', '/drafts', {});
  calls.length = 0;

  assert.deepEqual(await e2e.cleanUp(), { left: [] });
  assert.deepEqual(calls, [
    'DELETE /drafts/8',
    'DELETE /offers/7',
    'remove jane',
  ]);
});

test('records answers and shows what has changed', async () => {
  const offer = { id: '11111111-1111-4111-8111-111111111111', price: 1 };
  const { e2e } = createE2e({ 'GET /offers': offer });

  await e2e.record('before', 's', ['GET /offers', 'GET /plans']);
  offer.price = 2;
  offer.id = '22222222-2222-4222-8222-222222222222';
  await e2e.record('after', 's', ['GET /offers', 'GET /plans']);

  assert.deepEqual(await e2e.compare('before', 'after'), {
    differences: [
      {
        name: 'GET /offers',
        state: 'changed',
        removed: ['  "price": 1'],
        added: ['  "price": 2'],
      },
    ],
    pictures: [],
  });
});

test('records only what changes nothing, and only under a plain name', async () => {
  const { e2e } = createE2e();

  await assert.rejects(e2e.record('a', 's', ['DELETE /offers/1']), /Only GET/);
  await assert.rejects(e2e.record('../a', 's', []), /not a name/);
});

test('runs a case of the ignored folder, and reports its error', async () => {
  const { e2e, folder } = createE2e();

  mkdirSync(join(folder, 'cases'));
  writeFileSync(join(folder, 'cases', 'good.mjs'), "console.log('fine');");
  writeFileSync(
    join(folder, 'cases', 'bad.mjs'),
    "throw new Error('wrong price');",
  );

  const good = await e2e.run('good.mjs');
  const bad = await e2e.run('bad.mjs');

  assert.deepEqual([good.passed, good.output], [true, 'fine\n']);
  assert.equal(bad.passed, false);
  assert.match(bad.error, /wrong price/);
  await assert.rejects(e2e.run('../other.mjs'), /never stored in Git/);
});
