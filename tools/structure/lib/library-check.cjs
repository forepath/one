const { existsSync, readdirSync, readFileSync, statSync } = require('node:fs');
const { dirname, join, posix, relative } = require('node:path');

const {
  checkPlace,
  layout,
  locate,
  needsTest,
  topLevelFiles,
} = require('./layout.cjs');

const SOURCE = /\.(ts|html)$/;
const TEST = /\.spec\.ts$/;
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const TYPE_IMPORT = /^\s*(?:import|export)\s+type\s/;
/** Rules of a pattern may not be switched off inside a file. Exceptions are in the layout file, with a reason. */
const SWITCHED_OFF =
  /eslint-disable[^\n]*(?:@nx\/workspace-|max-lines|no-restricted-|no-explicit-any|member-ordering)/;

/** All files and empty folders below a folder, relative to it, with forward slashes. */
function readTree(root, folder = '') {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = posix.join(folder, entry.name);

      if (!entry.isDirectory()) return [path];

      const inside = readTree(root, path);

      return inside.length > 0 ? inside : [`${path}/`];
    },
  );
}

const lineCount = (text) =>
  text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

/** The reason in the layout file why a rule does not apply to a file, if there is one. */
function exceptionFor(rule, file) {
  return layout.exceptions[file]?.[rule];
}

/**
 * Checks one part of an area or contributor: what a lint rule for a single file cannot see.
 *
 * @param {string} workspace root of the repository
 * @param {string} root folder of the library, relative to the workspace
 * @returns {import('./layout.cjs').Problem[]}
 */
function checkLibrary(workspace, root) {
  const problems = [];
  const report = (rule, file, message) => {
    const path = posix.join(root, file);

    if (!exceptionFor(rule, path)) problems.push({ rule, file: path, message });
  };
  const place = locate(`${root}/src/index.ts`);

  for (const required of [
    'project.json',
    'package.json',
    'README.md',
    'LICENSE',
    'src/index.ts',
  ]) {
    if (!existsSync(join(workspace, root, required)))
      report('required-file', required, `${required} is missing.`);
  }

  if (!layout.parts[place.part] || !existsSync(join(workspace, root, 'src'))) {
    const message = checkPlace(`${root}/src/index.ts`);

    if (message) report('place', '', message);

    return problems;
  }

  if (layout.parts[place.part].registration) {
    const [registration] = topLevelFiles(place);

    if (existsSync(join(workspace, root, 'src', registration))) {
      checkKey(workspace, root, registration, place, report);
    } else {
      report(
        'required-file',
        `src/${registration}`,
        `The registration src/${registration} is missing.`,
      );
    }
  }

  const files = readTree(join(workspace, root, 'src'));

  checkFiles(workspace, root, files, report);
  checkFolders(files, report);

  return problems;
}

function checkKey(workspace, root, registration, { key }, report) {
  const text = readFileSync(join(workspace, root, 'src', registration), 'utf8');
  const declared = /\bkey:\s*(?:['"]([^'"]+)['"]|([A-Z_]+))/.exec(text);

  if (declared?.[1] && declared[1] !== key) {
    report(
      'key',
      `src/${registration}`,
      `The folder is called "${key}", but the registration says "${declared[1]}".`,
    );
  }
}

function checkFiles(workspace, root, files, report) {
  const known = new Set(files);

  for (const file of files) {
    const inSource = `src/${file}`;

    if (file.endsWith('/')) {
      report('empty-folder', inSource, 'Delete the empty folder.');
      continue;
    }

    const misplaced = checkPlace(posix.join(root, inSource));

    if (misplaced) report('place', inSource, misplaced);

    if (
      needsTest(posix.join(root, inSource)) &&
      !known.has(file.replace(/\.ts$/, '.spec.ts'))
    ) {
      report(
        'test',
        inSource,
        `Add a test next to it: ${file.split('/').at(-1).replace(/\.ts$/, '.spec.ts')}.`,
      );
    }

    if (
      SOURCE.test(file) &&
      statSync(join(workspace, root, inSource)).isFile()
    ) {
      checkText(
        inSource,
        readFileSync(join(workspace, root, inSource), 'utf8'),
        report,
      );
    }
  }
}

function checkText(file, text, report) {
  const lines = lineCount(text);
  const limit = file.endsWith('.html')
    ? layout.limits.templateLines.error
    : layout.limits.fileLines;

  // Tests grow with their cases, and splitting one only hides what it covers.
  if (!TEST.test(file) && lines > limit) {
    report(
      'lines',
      file,
      `${lines} lines, ${limit} are allowed. Split the file where the topic changes.`,
    );
  }

  if (SWITCHED_OFF.test(text)) {
    report(
      'switched-off',
      file,
      'Do not switch off a structure rule in the file. Add an exception with a reason to tools/structure/layout.json.',
    );
  }
}

/** Files directly in a folder, and states with their five files. */
function checkFolders(files, report) {
  const folders = new Map();

  for (const file of files.filter(
    (name) => !name.endsWith('/') && !TEST.test(name),
  )) {
    folders.set(dirname(file), [
      ...(folders.get(dirname(file)) ?? []),
      file.split('/').at(-1),
    ]);
  }

  for (const [folder, names] of folders) {
    const [kind] = folder.split('/');

    if (names.length > layout.limits.folderFiles && kind !== 'migrations') {
      report(
        'folder-size',
        `src/${folder}`,
        `${names.length} files, ${layout.limits.folderFiles} are allowed. Group them by topic, or split the area.`,
      );
    }

    if (
      layout.folders[kind]?.completeSet &&
      names.some((name) => name.endsWith('.actions.ts'))
    ) {
      const missing = layout.folders[kind].endings.filter(
        (ending) => !names.some((name) => name.endsWith(ending)),
      );

      if (missing.length > 0)
        report(
          'state',
          `src/${folder}`,
          `A state always has the same files. Missing: ${missing.join(', ')}.`,
        );
    }
  }
}

/** Files of one library that import each other in a circle, each circle once. Imports of types do not count. */
function findCircles(workspace, root) {
  const source = join(workspace, root, 'src');

  if (!existsSync(source)) return [];

  const files = new Set(
    readTree(source).filter((file) => file.endsWith('.ts') && !TEST.test(file)),
  );
  const resolve = (from, target) => {
    const path = posix.normalize(posix.join(posix.dirname(from), target));

    return [`${path}.ts`, `${path}/index.ts`, path].find((candidate) =>
      files.has(candidate),
    );
  };
  const imports = new Map(
    [...files].map((file) => {
      const text = readFileSync(join(source, file), 'utf8');
      const found = [...text.matchAll(IMPORT)].filter(
        ([statement]) => !TYPE_IMPORT.test(statement.trimStart()),
      );

      return [
        file,
        [
          ...new Set(
            found.map(([, target]) => resolve(file, target)).filter(Boolean),
          ),
        ],
      ];
    }),
  );
  const circles = [];
  const done = new Set();
  const path = [];
  const visit = (file) => {
    const start = path.indexOf(file);

    if (start >= 0) {
      circles.push([...path.slice(start), file]);

      return;
    }

    if (done.has(file)) return;

    path.push(file);
    for (const target of imports.get(file)) visit(target);
    path.pop();
    done.add(file);
  };

  for (const file of files) visit(file);

  return circles.map((circle) => ({
    rule: 'circle',
    file: relative('', join(root, 'src', circle[0])).replace(/\\/g, '/'),
    message: `Imports in a circle: ${circle.join(' > ')}.`,
  }));
}

module.exports = { checkLibrary, findCircles, readTree, lineCount };
