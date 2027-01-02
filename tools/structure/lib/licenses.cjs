const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join, posix } = require('node:path');

const { layout } = require('./layout.cjs');

const TEXTS = 'tools/structure/licenses';
const README = 'README.md';
const [LIST_START, LIST_END] = [
  '<!-- licenses:start -->',
  '<!-- licenses:end -->',
];
const PACKAGE_FILES = ['package.json', 'package-server.json'];
/** Builds that copy their files themselves and would forget the license. */
const BUILDS_WITH_ASSETS = [
  '@nx/js:tsc',
  '@nx/esbuild:esbuild',
  '@angular/build:application',
];

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** The product that a commercial license names is the domain of the project. */
function textOf(workspace, license, root) {
  const domain = root
    .split('/')
    .find((part) => part in layout.licenses.products);
  const file = license.text.replace(
    '<product>',
    layout.licenses.products[domain] ?? '',
  );

  return {
    file: posix.join(TEXTS, file),
    text: readFileSync(join(workspace, TEXTS, file), 'utf8'),
  };
}

function readLicense(project) {
  const names = (project.tags ?? [])
    .filter((tag) => tag.startsWith('license:'))
    .map((tag) => tag.slice('license:'.length));

  return names.length === 1 ? names[0] : undefined;
}

/** A build that copies its assets itself has to copy the license as well. */
function forgetsLicense(workspace, root, project) {
  const build = project.targets?.build;
  const webpackConfig = join(workspace, root, 'webpack.config.cjs');

  if (existsSync(webpackConfig))
    return !readFileSync(webpackConfig, 'utf8').includes("'LICENSE'");

  if (!build || !BUILDS_WITH_ASSETS.includes(build.executor)) return false;

  return !(build.options?.assets ?? []).some((asset) =>
    (typeof asset === 'string' ? asset : asset.glob).endsWith('LICENSE'),
  );
}

/**
 * Checks that the license file, the tag and the package files of one project say the same. Who may use whom is checked
 * by lint with the same tags.
 *
 * @returns {import('./layout.cjs').Problem[]}
 */
function checkLicense(workspace, root) {
  const problems = [];
  const report = (file, message) =>
    problems.push({ rule: 'license', file: posix.join(root, file), message });
  const project = readJson(join(workspace, root, 'project.json'));
  const name = readLicense(project);
  const license = layout.licenses.groups[name];

  if (!license) {
    report(
      'project.json',
      `Needs exactly one of the tags ${Object.keys(layout.licenses.groups)
        .map((key) => `license:${key}`)
        .join(', ')}.`,
    );

    return problems;
  }

  const { file, text } = textOf(workspace, license, root);
  const path = join(workspace, root, 'LICENSE');

  if (!existsSync(path) || readFileSync(path, 'utf8') !== text) {
    report(
      'LICENSE',
      `Has to be the same text as ${file}. Run: node tools/structure/check.mjs --update`,
    );
  }

  for (const packageFile of PACKAGE_FILES) {
    const packagePath = join(workspace, root, packageFile);

    if (
      existsSync(packagePath) &&
      readJson(packagePath).license !== license.spdx
    ) {
      report(packageFile, `"license" has to be "${license.spdx}".`);
    }
  }

  if (forgetsLicense(workspace, root, project)) {
    report(
      'project.json',
      'The build has to copy the LICENSE file. Add it to "assets".',
    );
  }

  return problems;
}

/** Writes the license file and the entry in the package files of one project from its tag. */
function updateLicense(workspace, root) {
  const license =
    layout.licenses.groups[
      readLicense(readJson(join(workspace, root, 'project.json')))
    ];

  if (!license) return;

  writeFileSync(
    join(workspace, root, 'LICENSE'),
    textOf(workspace, license, root).text,
  );

  for (const packageFile of PACKAGE_FILES) {
    const path = join(workspace, root, packageFile);

    if (!existsSync(path)) continue;

    const text = readFileSync(path, 'utf8');
    const { license: current, ...content } = JSON.parse(text);

    if (current === license.spdx) continue;

    const entries = Object.entries(content);
    const index =
      Math.max(
        entries.findIndex(([key]) => key === 'version'),
        0,
      ) + 1;

    entries.splice(index, 0, ['license', license.spdx]);
    writeFileSync(
      path,
      `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`,
    );
  }
}

/** The lists for the README, one for each license. */
function createList(workspace, roots) {
  return Object.entries(layout.licenses.groups)
    .map(([name, { title, description }]) => {
      const members = roots
        .filter(
          (root) =>
            readLicense(readJson(join(workspace, root, 'project.json'))) ===
            name,
        )
        .sort()
        .map(
          (root) =>
            `- [\`${root}\`](./${root}/) ([LICENSE](./${root}/LICENSE))`,
        );

      return `<details>\n<summary><b>${title}</b></summary>\n\n${description}\n\n${members.join('\n')}\n\n</details>`;
    })
    .join('\n\n');
}

function splitReadme(workspace) {
  const text = readFileSync(join(workspace, README), 'utf8');
  const [start, end] = [text.indexOf(LIST_START), text.indexOf(LIST_END)];

  if (start < 0 || end < start)
    throw new Error(`${README} needs the marks ${LIST_START} and ${LIST_END}`);

  return {
    before: text.slice(0, start + LIST_START.length),
    list: text.slice(start + LIST_START.length, end).trim(),
    after: text.slice(end),
  };
}

function checkReadme(workspace, roots) {
  if (splitReadme(workspace).list === createList(workspace, roots)) return [];

  return [
    {
      rule: 'license',
      file: README,
      message:
        'The list of licenses is outdated. Run: node tools/structure/check.mjs --update',
    },
  ];
}

function updateReadme(workspace, roots) {
  const { before, after } = splitReadme(workspace);

  writeFileSync(
    join(workspace, README),
    `${before}\n\n${createList(workspace, roots)}\n\n${after}`,
  );
}

module.exports = {
  checkLicense,
  checkReadme,
  createList,
  readLicense,
  updateLicense,
  updateReadme,
};
