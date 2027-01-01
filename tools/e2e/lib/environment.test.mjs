import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkEnvironment } from './environment.mjs';

const NAMES = ['postgres', 'api', 'worker', 'scheduler'].map(
  (name) => `billing-manager-${name}`,
);
const check = (lines, isUp) =>
  checkEnvironment('decabill', {
    run: async () => ({ stdout: lines.join('\n') }),
    request: async (address) => {
      if (!isUp(address)) throw new Error('refused');

      return { ok: true };
    },
  });

test('is ready when everything runs', async () => {
  const result = await check(
    NAMES.map((name) => `${name}|Up 2 hours (healthy)`),
    () => true,
  );

  assert.deepEqual(result, {
    product: 'decabill',
    isReady: true,
    problems: [],
    console: 'http://localhost:4202',
  });
});

test('names what is missing and how to start it', async () => {
  const lines = NAMES.slice(0, 3).map(
    (name) =>
      `${name}|Up 2 hours (${name.endsWith('worker') ? 'unhealthy' : 'healthy'})`,
  );
  const { isReady, problems, console } = await check(lines, (address) =>
    address.includes('8026'),
  );

  assert.equal(isReady, false);
  assert.deepEqual(problems, [
    'billing-manager-worker: Up 2 hours (unhealthy)',
    'billing-manager-scheduler: does not run',
    'The API does not answer. Start it: npx nx run decabill-backend-billing-manager:start-containers',
  ]);
  assert.match(console, /serve$/);
});

test('knows only our products', async () => {
  await assert.rejects(checkEnvironment('toString'), /Unknown product/);
});
