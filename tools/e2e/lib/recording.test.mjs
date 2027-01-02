import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  compareRecordings,
  compareTexts,
  normalize,
  toText,
} from './recording.mjs';

const [A, B] = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
];

test('two runs with other ids, times and key order are the same', () => {
  assert.equal(
    toText({
      id: A,
      createdAt: '2027-01-01T10:00:00.000Z',
      items: [{ parent: A }],
    }),
    toText({
      items: [{ parent: B }],
      createdAt: '2027-01-02T11:30:00+01:00',
      id: B,
    }),
  );
});

test('still notices that an id points to another entry', () => {
  assert.notEqual(normalize(`${A} ${A}`), normalize(`${A} ${B}`));
});

test('shows the lines that differ, also if one appears less often', () => {
  assert.deepEqual(compareTexts('a\nb\nb', 'a\nb\nc'), {
    removed: ['b'],
    added: ['c'],
  });
});

test('names what is new, missing and changed', () => {
  assert.deepEqual(
    compareRecordings({ a: '1', b: '1', c: '1' }, { a: '1', b: '2', d: '1' }),
    [
      { name: 'b', state: 'changed', removed: ['1'], added: ['2'] },
      { name: 'c', state: 'missing' },
      { name: 'd', state: 'new' },
    ],
  );
});
