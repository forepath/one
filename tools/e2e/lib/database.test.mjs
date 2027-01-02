import assert from 'node:assert/strict';
import { test } from 'node:test';

import { query } from './database.mjs';

test('hands values over separately and splits the answer', async () => {
  const calls = [];
  const sent = [];
  const run = (program, parameters, done) => {
    calls.push([program, parameters]);
    setImmediate(() => done(null, '1|Jane\n2|Joan\n', ''));

    return { stdin: { end: (sql) => sent.push(sql) } };
  };
  const rows = await query(
    'db',
    "SELECT id, name FROM users WHERE email = :'email'",
    { email: "o'hara; --" },
    run,
  );

  assert.deepEqual(rows, [
    ['1', 'Jane'],
    ['2', 'Joan'],
  ]);
  assert.deepEqual(calls[0][1].slice(-2), ['-v', "email=o'hara; --"]);
  assert.ok(!sent[0].includes('hara'));
});

test('reports errors and missing values', async () => {
  const run = (_program, _parameters, done) => {
    setImmediate(() => done(new Error('exit 1'), '', 'ERROR: no such table\n'));

    return { stdin: { end() {} } };
  };

  await assert.rejects(query('db', 'SELECT 1', {}, run), /no such table/);
  assert.throws(() => query('db', "SELECT :'id'", {}, run), /No value for id/);
});
