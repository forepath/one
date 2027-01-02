const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const { layout, locate } = require('./layout.cjs');
const { findCircles, lineCount, readTree } = require('./library-check.cjs');

/**
 * Patterns that old libraries still violate. They are only counted: the number per library may fall, but never rise.
 * Migrated areas and contributors are checked strictly instead and never get an entry.
 */
const PATTERNS = {
  'constant outside constants/': (text, file) =>
    /\.(constants|settings|scopes|tokens)\.ts$/.test(file)
      ? 0
      : count(text, /^export const [A-Z][A-Z0-9_]+\b/gm),
  enum: (text) => count(text, /^(?:export )?(?:const )?enum \w+/gm),
  'environment variable': (text) => count(text, /\bprocess\.env\b/g),
  'file too long': (text, file) =>
    Number(
      lineCount(text) >
        (file.endsWith('.html')
          ? layout.limits.templateLines.error
          : layout.limits.fileLines),
    ),
  'helper not named .utils.ts': (_text, file) =>
    Number(/\.(util|helper|helpers)\.ts$/.test(file)),
  'missing test': (_text, file, files) =>
    Number(
      layout.testedEndings.some((ending) => file.endsWith(ending)) &&
        !files.has(file.replace(/\.ts$/, '.spec.ts')),
    ),
  'old @Input or @Output': (text) => count(text, /^\s*@(?:Input|Output)\(/gm),
};

const count = (text, pattern) => text.match(pattern)?.length ?? 0;

/** Violations of one old library by pattern. Patterns without any are left out. */
function countViolations(workspace, root) {
  const source = join(workspace, root, 'src');
  const result = {};

  if (!existsSync(source)) return result;

  const files = new Set(readTree(source));

  for (const file of files) {
    if (
      !/\.(ts|html)$/.test(file) ||
      /\.(spec|stories|d)\.ts$/.test(file) ||
      file.includes('migrations/')
    )
      continue;

    const text = readFileSync(join(source, file), 'utf8');

    for (const [name, violations] of Object.entries(PATTERNS)) {
      const found = violations(text, file, files);

      if (found > 0) result[name] = (result[name] ?? 0) + found;
    }
  }

  const circles = findCircles(workspace, root).length;

  if (circles > 0) result.circle = circles;

  return Object.fromEntries(
    Object.entries(result).sort(([a], [b]) => a.localeCompare(b)),
  );
}

/** Libraries below `libs/` that are neither an area nor a contributor yet. */
const isOld = (root) =>
  root.startsWith('libs/') && !locate(`${root}/src/index.ts`);

/**
 * Compares the current numbers with the recorded ones.
 *
 * @returns {{ problems: import('./layout.cjs').Problem[], outdated: boolean }} `outdated` if numbers fell
 */
function compareWithRecorded(current, recorded) {
  const problems = [];
  let outdated = false;

  for (const root of new Set([
    ...Object.keys(current),
    ...Object.keys(recorded),
  ])) {
    const now = current[root] ?? {};
    const before = recorded[root] ?? {};

    for (const name of new Set([...Object.keys(now), ...Object.keys(before)])) {
      const [found, allowed] = [now[name] ?? 0, before[name] ?? 0];

      if (found > allowed) {
        problems.push({
          rule: 'old-code',
          file: root,
          message: `"${name}": ${found}, recorded are ${allowed}. New code follows the patterns, see tools/structure/README.md.`,
        });
      }

      outdated ||= found < allowed;
    }
  }

  return { problems, outdated };
}

module.exports = { compareWithRecorded, countViolations, isOld };
