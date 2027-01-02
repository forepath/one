import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parse } from 'yaml';

import { mergeDescriptions } from './merge-descriptions.mjs';

const base = {
  name: 'app',
  text: `openapi: 3.1.0
info:
  title: App
paths:
  /users:
    get:
      responses:
        '200': { $ref: '#/components/schemas/User' }

components:
  parameters:
    Id: { in: path, name: id }
  schemas:
    # A person
    User:
      type: object
`,
};
const part = (text) => ({ name: 'acme', text });

test('adds paths and components of the parts and keeps the rest as it is', () => {
  const merged = mergeDescriptions(base, [
    part(`paths:
  /acme:
    get:
      responses:
        '200':
          $ref: '#/components/schemas/Acme'
components:
  schemas:
    Acme:
      type: object
      properties:
        owner:
          $ref: '#/components/schemas/User'
  headers:
    Total: { schema: { type: integer } }
`),
    { name: 'empty', text: 'paths:\n  /empty:\n    get: {}\n' },
  ]);
  const { paths, components } = parse(merged);

  assert.deepEqual(Object.keys(paths), ['/users', '/acme', '/empty']);
  assert.deepEqual(Object.keys(components), [
    'parameters',
    'schemas',
    'headers',
  ]);
  assert.deepEqual(Object.keys(components.schemas), ['User', 'Acme']);
  assert.ok(merged.startsWith(base.text.split('\n\ncomponents')[0]));
  assert.ok(merged.includes('# A person'));
});

test('gives back the same text without parts', () => {
  assert.equal(mergeDescriptions(base, []), base.text);
});

test('refuses the same name twice', () => {
  assert.throws(
    () => mergeDescriptions(base, [part('paths:\n  /users:\n    get: {}\n')]),
    /"paths\.\/users".*app.*acme/,
  );
  assert.throws(
    () =>
      mergeDescriptions(base, [
        part('components:\n  schemas:\n    User: {}\n'),
      ]),
    /"components\.schemas\.User"/,
  );
});

test('refuses references to something that nobody describes', () => {
  assert.throws(
    () =>
      mergeDescriptions(base, [
        part(
          "paths:\n  /acme:\n    get:\n      $ref: '#/components/schemas/Gone'\n",
        ),
      ]),
    /components\/schemas\/Gone/,
  );
});

test('merges live messages too', () => {
  const live = {
    name: 'app',
    text: 'asyncapi: 3.0.0\nchannels:\n  a: {}\noperations:\n  sendA: {}\n',
  };
  const merged = parse(
    mergeDescriptions(live, [
      part('channels:\n  b: {}\noperations:\n  sendB: {}\n'),
    ]),
  );

  assert.deepEqual(
    [Object.keys(merged.channels), Object.keys(merged.operations)],
    [
      ['a', 'b'],
      ['sendA', 'sendB'],
    ],
  );
});
