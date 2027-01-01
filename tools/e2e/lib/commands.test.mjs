import assert from 'node:assert/strict';
import { test } from 'node:test';

import { COMMANDS, isSuccessful, readInput, usage } from './commands.mjs';

test('reads the words of a command line', () => {
  assert.deepEqual(readInput('user', ['decabill', 'admin', 'acme']), {
    product: 'decabill',
    role: 'admin',
    tenant: 'acme',
  });
  assert.deepEqual(
    readInput('request', ['s', 'POST', '/offers', '{"name":"A"}']).body,
    { name: 'A' },
  );
  assert.deepEqual(
    readInput('record', ['before', 's', 'GET /offers', '/offers']).targets,
    ['GET /offers', '/offers'],
  );
});

test('says what is wrong with them', () => {
  assert.throws(() => readInput('toString', []), /Unknown command/);
  assert.throws(() => readInput('request', ['s', 'GET']), /path/);
  assert.throws(
    () => readInput('create', ['s', '/offers', '{']),
    /not valid JSON/,
  );
});

test('describes every command', () => {
  for (const name of Object.keys(COMMANDS))
    assert.ok(usage().includes(`  ${name}`));

  assert.match(usage(), /user <product> \[role\] \[tenant\]/);
});

test('a failed case and a leftover are not a success', () => {
  assert.equal(isSuccessful('run', { passed: false }), false);
  assert.equal(isSuccessful('clean-up', { left: [{}] }), false);
  assert.equal(isSuccessful('sessions', []), true);
});
