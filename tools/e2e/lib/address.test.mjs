import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertAllowed } from './address.mjs';

test('only local addresses are allowed', () => {
  for (const address of [
    'http://localhost:3200/api',
    'http://127.0.0.1:1',
    'http://[::1]:1',
  ]) {
    assert.equal(assertAllowed(address, {}), address);
  }

  for (const address of [
    'https://example.com',
    'http://localhost.example.com',
    'http://localhost@example.com',
  ]) {
    assert.throws(() => assertAllowed(address, {}), /not a local address/);
  }
});

test('another address has to be named exactly', () => {
  const env = { E2E_ALLOW_HOST: 'staging.example.com' };

  assert.ok(assertAllowed('https://staging.example.com/api', env));
  assert.throws(() => assertAllowed('https://example.com', env));
  assert.throws(() => assertAllowed('https://staging.example.com:8443', env));
});
