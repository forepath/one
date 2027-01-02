#!/usr/bin/env node
// Checks the structure of all libraries against layout.json. See README.md.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { layout, locate } = require('./lib/layout.cjs');
const { checkAgentRules } = require('./lib/agent-rules.cjs');
const { checkLibrary, findCircles } = require('./lib/library-check.cjs');
const {
  compareWithRecorded,
  countViolations,
  isOld,
} = require('./lib/old-code.cjs');
const {
  checkLicense,
  checkReadme,
  updateLicense,
  updateReadme,
} = require('./lib/licenses.cjs');
const { checkPackages } = require('./lib/packages.cjs');
const { checkTranslations } = require('./lib/translations.cjs');
const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, '../..');
const recordedFile = join(here, 'known-violations.json');
const update = process.argv.includes('--update');

// New files count before they are committed.
const roots = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '*project.json'],
  {
    cwd: workspace,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
)
  .split('\n')
  .filter(
    (file) =>
      file.endsWith('/project.json') && existsSync(join(workspace, file)),
  )
  .map((file) => dirname(file))
  .sort();
const migrated = roots.filter((root) => locate(`${root}/src/index.ts`));
const problems = migrated.flatMap((root) => [
  ...checkLibrary(workspace, root),
  ...findCircles(workspace, root),
]);

if (update) {
  roots.forEach((root) => updateLicense(workspace, root));
  updateReadme(workspace, roots);
}

problems.push(
  ...roots.flatMap((root) => checkLicense(workspace, root)),
  ...checkReadme(workspace, roots),
  ...checkTranslations(workspace, roots),
  ...['', ...roots].flatMap((root) => checkPackages(workspace, root)),
);
problems.push(...checkAgentRules(workspace, { update }));

for (const file of Object.keys(layout.exceptions)) {
  if (!existsSync(join(workspace, file))) {
    problems.push({
      rule: 'exception',
      file,
      message:
        'The file of this exception is gone. Remove it from layout.json.',
    });
  }
}

const current = Object.fromEntries(
  roots
    .filter(isOld)
    .map((root) => [root, countViolations(workspace, root)])
    .filter(([, found]) => Object.keys(found).length > 0),
);
const recorded = existsSync(recordedFile)
  ? JSON.parse(readFileSync(recordedFile, 'utf8'))
  : current;
const { problems: increased, outdated } = compareWithRecorded(
  current,
  recorded,
);

problems.push(...increased);

if (!existsSync(recordedFile) || (update && increased.length === 0)) {
  writeFileSync(recordedFile, `${JSON.stringify(current, null, 2)}\n`);
} else if (outdated) {
  problems.push({
    rule: 'old-code',
    file: 'tools/structure/known-violations.json',
    message:
      'There are fewer violations than recorded. Record that with: node tools/structure/check.mjs --update',
  });
}

for (const { rule, file, message } of problems)
  console.error(`${file}\n  ${message} (${rule})`);

console.log(
  problems.length > 0
    ? `\n${problems.length} problem(s) in the structure`
    : `Structure is fine: ${migrated.length} migrated part(s), ${Object.keys(current).length} old libraries`,
);
process.exitCode = problems.length > 0 ? 1 : 0;
