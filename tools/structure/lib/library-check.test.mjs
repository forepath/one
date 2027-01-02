import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import checkModule from './library-check.cjs';
import layoutModule from './layout.cjs';
import oldCodeModule from './old-code.cjs';

const { checkLibrary, findCircles, lineCount } = checkModule;
const { compareWithRecorded, countViolations, isOld } = oldCodeModule;
const root = 'libs/domains/decabill/areas/offers/backend';
const files = [
  'project.json',
  'package.json',
  'README.md',
  'LICENSE',
  'src/index.ts',
];
let workspace;

const write = (file, text = '', base = root) => {
  mkdirSync(dirname(join(workspace, base, file)), { recursive: true });
  writeFileSync(join(workspace, base, file), text);
};
const rules = (base = root) =>
  checkLibrary(workspace, base).map(
    ({ rule, file }) => `${rule} ${file.slice(base.length + 1)}`,
  );

beforeEach(() => {
  workspace = mkdtempSync(join(os.tmpdir(), 'structure-'));
  for (const file of files) write(file);
  write(
    'src/offers.area.ts',
    "export default defineArea({ key: 'offers' });\n",
  );
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

test('accepts a complete library', () => {
  write('src/services/a.service.ts');
  write('src/services/a.service.spec.ts');
  assert.deepEqual(rules(), []);
});

test('reports missing files and a wrong key', () => {
  rmSync(join(workspace, root, 'LICENSE'));
  write('src/offers.area.ts', "export default defineArea({ key: 'offer' });\n");
  assert.deepEqual(rules(), [
    'required-file LICENSE',
    'key src/offers.area.ts',
  ]);

  rmSync(join(workspace, root, 'src/offers.area.ts'));
  assert.deepEqual(rules(), [
    'required-file LICENSE',
    'required-file src/offers.area.ts',
  ]);
});

test('reports an unknown part once', () => {
  const other = 'libs/domains/decabill/areas/offers/frontend';

  for (const file of files) write(file, '', other);
  assert.deepEqual(rules(other), ['place ']);
});

test('reports missing tests, empty folders, long files and switched off rules', () => {
  write('src/services/a.service.ts', 'x;\n'.repeat(501));
  write('src/utils/b.utils.ts', '/* eslint-disable max-lines */\n');
  write('src/utils/b.utils.spec.ts', 'x;\n'.repeat(501));
  mkdirSync(join(workspace, root, 'src/dto'));
  assert.deepEqual(rules().sort(), [
    'empty-folder src/dto/',
    'lines src/services/a.service.ts',
    'switched-off src/utils/b.utils.ts',
    'test src/services/a.service.ts',
  ]);
});

test('accepts an exception with a reason', () => {
  const path = `${root}/src/utils/b.utils.ts`;

  write('src/utils/b.utils.ts', 'x;\n'.repeat(501));
  write('src/utils/b.utils.spec.ts');
  layoutModule.layout.exceptions[path] = {
    lines: 'Generated list of countries',
  };

  try {
    assert.deepEqual(rules(), []);
  } finally {
    delete layoutModule.layout.exceptions[path];
  }
});

test('limits the files of a folder, but not the migrations', () => {
  for (let i = 10; i < 36; i += 1) {
    write(`src/entities/e${i}.entity.ts`);
    write(`src/migrations/18300000000${i}-m.ts`);
  }

  assert.deepEqual(rules(), ['folder-size src/entities']);
});

test('asks for all files of a state', () => {
  const ui = 'libs/domains/decabill/areas/offers/console';

  for (const file of files) write(file, '', ui);
  write('src/offers.area-ui.ts', '', ui);
  write('src/state/offers/offers.actions.ts', '', ui);
  write('src/state/offers/index.ts', '', ui);
  assert.deepEqual(rules(ui), ['state src/state/offers']);
});

test('finds circles, but not through types', () => {
  write('src/utils/a.utils.ts', "import { b } from './b.utils';\n");
  write(
    'src/utils/b.utils.ts',
    "import {\n  c,\n} from '../services';\nexport * from './a.utils';\n",
  );
  write(
    'src/services/index.ts',
    "import type { A } from '../utils/a.utils';\n",
  );

  const [circle, ...others] = findCircles(workspace, root);

  assert.deepEqual(others, []);
  assert.match(
    circle.message,
    /utils\/a.utils.ts > utils\/b.utils.ts > utils\/a.utils.ts/,
  );
  assert.deepEqual(findCircles(workspace, 'libs/none'), []);
});

test('counts the patterns old libraries violate', () => {
  const old = 'libs/domains/decabill/backend/feature-x';

  write(
    'src/lib/a.service.ts',
    `export const LIMIT = Number(process.env.LIMIT);\nexport enum Kind {}\n@Input() x;\n${'x;\n'.repeat(500)}`,
    old,
  );
  write('src/lib/b.util.ts', '', old);
  write('src/lib/c.constants.ts', 'export const C = 1;\n', old);
  write('src/lib/a.spec.ts', 'export enum Other {}\n', old);
  assert.deepEqual(countViolations(workspace, old), {
    'constant outside constants/': 1,
    enum: 1,
    'environment variable': 1,
    'file too long': 1,
    'helper not named .utils.ts': 1,
    'missing test': 1,
    'old @Input or @Output': 1,
  });
  assert.equal(isOld(old), true);
  assert.equal(isOld(root), false);
  assert.equal(isOld('apps/decabill/x'), false);
});

test('lets the recorded numbers fall, but never rise', () => {
  assert.deepEqual(
    compareWithRecorded({ a: { enum: 1 } }, { a: { enum: 1 } }),
    { problems: [], outdated: false },
  );
  assert.equal(compareWithRecorded({}, { a: { enum: 1 } }).outdated, true);

  const { problems } = compareWithRecorded(
    { a: { enum: 2 }, b: { circle: 1 } },
    { a: { enum: 1 } },
  );

  assert.deepEqual(
    problems.map(({ file }) => file),
    ['a', 'b'],
  );
});

test('counts lines with and without a last line break', () => {
  assert.equal(lineCount('a\nb'), 2);
  assert.equal(lineCount('a\nb\n'), 2);
});
