const { readFileSync } = require('node:fs');
const { join } = require('node:path');

/** @typedef {{ rule: string, file: string, message: string }} Problem */

const layout = JSON.parse(
  readFileSync(join(__dirname, '..', 'layout.json'), 'utf8'),
);
const PART_PATTERN =
  /(?:^|\/)libs\/domains\/([a-z0-9-]+)\/(areas|contributors)\/([a-z0-9-]+)\/([a-z0-9-]+)(?:\/(.*))?$/;
const SPEC = /\.spec\.ts$/;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Where a file belongs, or `undefined` outside of areas and contributors. */
function locate(file) {
  const match = PART_PATTERN.exec(file.replace(/\\/g, '/'));

  if (!match) {
    return undefined;
  }

  const [, domain, kind, key, partName, rest = ''] = match;
  const part = layout.partAliases[partName] ?? partName;

  return {
    domain,
    kind,
    key,
    partName,
    part,
    inside: rest.startsWith('src/') ? rest.slice(4) : undefined,
  };
}

/** Files that may be next to `index.ts`: the registration, or the interface of an `api` part. */
function topLevelFiles({ kind, key, part }) {
  const { registration, topLevel = [] } = layout.parts[part];

  return [...(registration ? [registration[kind]] : []), ...topLevel].map(
    (name) => name.replace('{key}', key),
  );
}

const list = (values) => values.join(', ');

/** The ending of a file name that the folder allows, for example `.service.ts`. A test counts like the file it tests. */
function endingOf(name, folder) {
  const tested = SPEC.test(name) ? name.replace(SPEC, '.ts') : name;

  return [...layout.folders[folder].endings]
    .sort((a, b) => b.length - a.length)
    .find((ending) => tested.endsWith(ending) && tested.length > ending.length);
}

/** All folders with this ending, to say where a misplaced file belongs. */
function foldersFor(name, part) {
  return layout.parts[part].folders.filter(
    (folder) => folder !== 'migrations' && endingOf(name, folder),
  );
}

/** What is wrong with the place or name of one file, as a sentence that says what to do. */
function checkPlace(file) {
  const place = locate(file);

  if (!place) {
    return undefined;
  }

  if (!layout.parts[place.part]) {
    return `"${place.partName}" is no part of ${place.kind === 'areas' ? 'an area' : 'a contributor'}. Allowed: ${list(Object.keys(layout.parts))}, or in Agenstra ${list(Object.keys(layout.partAliases))}.`;
  }

  if (place.inside === undefined) {
    return undefined;
  }

  const segments = place.inside.split('/');
  const name = segments.at(-1);

  if (segments.length === 1) {
    const allowed = ['index.ts', 'test-setup.ts', ...topLevelFiles(place)];

    return allowed.includes(name.replace(SPEC, '.ts'))
      ? undefined
      : `Only ${list(allowed)} may be at the top level. Move ${name} into one of the folders: ${list(layout.parts[place.part].folders)}.`;
  }

  return checkFolder(place, segments, name);
}

function checkFolder(place, segments, name) {
  const [folder, ...inner] = segments;
  const { folders } = layout.parts[place.part];

  if (!folders.includes(folder)) {
    return `The folder "${folder}" is not allowed in the ${place.partName} part. Use one of: ${list(folders)}. A new kind of folder is added to tools/structure/layout.json first.`;
  }

  const { endings, pattern, example, folderPerItem } = layout.folders[folder];
  const between = inner.slice(0, -1);
  const wrong = between.find((segment) => !KEBAB.test(segment));

  if (wrong) {
    return `The folder name "${wrong}" has to be in lower case with hyphens.`;
  }

  // One folder for the topic, and where every item has a folder of its own, that one in addition.
  if (between.length > (folderPerItem ? 2 : 1)) {
    return `${segments.join('/')} is nested too deeply. Below "${folder}/", ${folderPerItem ? 'one folder for the topic and one per item are' : 'only one folder for the topic is'} allowed.`;
  }

  if (folder === 'migrations' && SPEC.test(name)) {
    return 'Migrations never have a test file. The application would load it as a migration.';
  }

  if (pattern) {
    return new RegExp(pattern).test(name)
      ? undefined
      : `Files in "${folder}/" are named like ${example}.`;
  }

  // `index.ts` joins the files of one state or the lazily loaded ones of a page.
  if (folderPerItem && name === 'index.ts') {
    return undefined;
  }

  if (!endingOf(name, folder)) {
    const better = foldersFor(name, place.part);

    return better.length > 0
      ? `${name} belongs in "${better.join('/" or "')}/", not in "${folder}/".`
      : `Files in "${folder}/" end in ${list(endings)}. Rename ${name}.`;
  }

  if (!KEBAB.test(name.slice(0, name.indexOf('.')))) {
    return `The file name ${name} has to be in lower case with hyphens.`;
  }

  return folderPerItem && between.length === 0 && !name.endsWith('.routes.ts')
    ? `Every ${folder === 'state' ? 'state' : folder.slice(0, -1)} has its own folder: ${folder}/${name.slice(0, name.indexOf('.'))}/${name}.`
    : undefined;
}

/** Whether a file of this name needs a test next to it. */
function needsTest(file) {
  const place = locate(file);

  if (!place?.inside || SPEC.test(file)) {
    return false;
  }

  const [folder] = place.inside.split('/');

  return (
    layout.testedFolders.includes(folder) ||
    layout.testedEndings.some((ending) => file.endsWith(ending))
  );
}

/** `offer-issue.service.ts` contains `OfferIssueService`. */
function classNameFor(name) {
  return name
    .replace(/\.ts$/, '')
    .split(/[.-]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

module.exports = {
  layout,
  locate,
  topLevelFiles,
  checkPlace,
  needsTest,
  classNameFor,
  endingOf,
};
