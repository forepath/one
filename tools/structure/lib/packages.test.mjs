import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const { checkPackages } = createRequire(import.meta.url)('./packages.cjs');

function check(content) {
  const workspace = mkdtempSync(join(tmpdir(), 'packages-'));

  mkdirSync(join(workspace, 'lib'));

  if (content)
    writeFileSync(join(workspace, 'lib/package.json'), JSON.stringify(content));

  return checkPackages(workspace, 'lib').map(
    ({ message }) => message.split('"')[1],
  );
}

test('accepts exact versions, and our own libraries without one', () => {
  const dependencies = {
    a: '1.2.3',
    b: '2.0.0-beta.1',
    c: 'npm:@scope/other@1.0.0',
    '@forepath/shared': '*',
    '@decabill/offers': '*',
  };

  assert.deepEqual(check({ dependencies }), []);
  assert.deepEqual(check(), []);
});

test('finds ranges in every list of packages', () => {
  assert.deepEqual(
    check({
      dependencies: { a: '^1.2.3' },
      devDependencies: { b: '~1.2.3' },
      peerDependencies: { c: '>=1', d: '*' },
    }),
    ['a', 'b', 'c', 'd'],
  );
});
