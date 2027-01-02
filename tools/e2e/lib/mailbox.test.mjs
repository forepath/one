import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findCode, Mailbox, textOf } from './mailbox.mjs';

const message = (body, created, encoding) => ({
  Created: new Date(created).toISOString(),
  MIME: {
    Parts: [
      { Headers: { 'Content-Type': ['text/html'] }, Body: '<b>ZZZ999</b>' },
      {
        Headers: {
          'Content-Type': ['text/plain; charset=utf-8'],
          'Content-Transfer-Encoding': [encoding],
        },
        Body: body,
      },
    ],
  },
});

test('reads the plain text in every encoding', () => {
  assert.equal(
    textOf(message('Gr=C3=BC=\r\n=C3=9Fe', 0, 'quoted-printable')),
    'Grüße',
  );
  assert.equal(
    textOf(message(Buffer.from('Grüße').toString('base64'), 0, 'base64')),
    'Grüße',
  );
  assert.equal(textOf({ Content: { Headers: {}, Body: 'Hello' } }), 'Hello');
});

test('finds the code on its own line and nothing that only looks like one', () => {
  assert.equal(
    findCode('Use this code:\r\n\r\nUXMMKF\r\n\r\nIt expires shortly.'),
    'UXMMKF',
  );
  assert.equal(
    findCode('PLEASE confirm\n1234567\n#A1B2C3\nORDER 123456'),
    null,
  );
});

test('waits for a new code and ignores the last one', async () => {
  let asked = 0;
  const request = async (address) => {
    assert.match(address, /query=jane%40example\.com/);
    asked += 1;

    const items = [message('Code\nOLD111', 1_000, '7bit')];

    return {
      ok: true,
      json: async () => ({
        items:
          asked < 3
            ? items
            : [message('Code\nNEW222', 3_000, '7bit'), ...items],
      }),
    };
  };
  const mailbox = new Mailbox('http://localhost:1', request);

  assert.equal(
    await mailbox.waitForCode('jane@example.com', 2_000, { everyMs: 1 }),
    'NEW222',
  );
  await assert.rejects(
    mailbox.waitForCode('jane@example.com', 9_000, {
      timeoutMs: 5,
      everyMs: 1,
    }),
    /No email/,
  );
});
