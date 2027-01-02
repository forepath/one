import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const { checkTranslations } = createRequire(import.meta.url)(
  './translations.cjs',
);
const LIBRARY = 'libs/domains/decabill/contributors/sample/console';
const APP = 'apps/spirde/frontend-billing-console';
const MAIN = 'apps/decabill/frontend-billing-console/src/i18n/messages.de.xlf';
const TEXTS = `${LIBRARY}/src/i18n`;
let workspace;

const write = (file, content) => {
  mkdirSync(dirname(join(workspace, file)), { recursive: true });
  writeFileSync(join(workspace, file), content);
};
const units = (...ids) =>
  ids.map((id) => `<trans-unit id="${id}" datatype="html">`).join('\n');
const writeApp = (de) =>
  write(`${APP}/project.json`, JSON.stringify({ i18n: { locales: { de } } }));
const check = () =>
  checkTranslations(workspace, [LIBRARY, APP]).map(({ message }) => message);

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'translations-'));
  write(`${LIBRARY}/project.json`, '{}');
  write(`${TEXTS}/messages.xlf`, units('sample-name'));
  write(`${TEXTS}/messages.de.xlf`, units('sample-name'));
  writeApp([MAIN, `${TEXTS}/messages.de.xlf`]);
});
afterEach(() => rmSync(workspace, { recursive: true }));

test('accepts texts that every console reads', () => {
  assert.deepEqual(check(), []);
});

test('finds consoles that do not read the texts', () => {
  writeApp(MAIN);
  assert.deepEqual(check(), [
    `Add ${TEXTS}/messages.de.xlf to i18n.locales.de.`,
  ]);
});

test('leaves the consoles of other products alone', () => {
  writeApp('apps/agenstra/frontend-agent-console/src/i18n/messages.de.xlf');
  assert.deepEqual(check(), []);
});

test('finds texts without a translation or with a foreign id', () => {
  write(`${TEXTS}/messages.xlf`, units('sample-name', 'featureOther-name'));
  assert.deepEqual(check(), [
    'The id featureOther-name has to start with "sample-".',
    'These texts are missing: featureOther-name.',
  ]);
});

test('needs the texts in English', () => {
  rmSync(join(workspace, `${TEXTS}/messages.xlf`));
  assert.deepEqual(check(), [
    'The texts in English (messages.xlf) are missing.',
  ]);
});
