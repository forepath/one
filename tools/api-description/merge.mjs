// node tools/api-description/merge.mjs <application>…: writes dist/api-description/<application>/{openapi,asyncapi}.yaml
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mergeDescriptions } from './merge-descriptions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['openapi.yaml', 'asyncapi.yaml'];

/** Where the description of each application is, and which parts of areas and contributors belong to it. */
const APPLICATIONS = {
  'billing-manager': {
    spec: 'libs/domains/decabill/backend/feature-billing-manager/spec',
    domain: 'decabill',
    parts: ['backend'],
  },
  'agent-controller': {
    spec: 'libs/domains/agenstra/backend/feature-agent-controller/spec',
    domain: 'agenstra',
    parts: ['backend', 'controller'],
  },
  'agent-manager': {
    spec: 'libs/domains/agenstra/backend/feature-agent-manager/spec',
    domain: 'agenstra',
    parts: ['manager'],
  },
};

const listFolders = (path) =>
  existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map(({ name }) => join(path, name))
        .sort()
    : [];

function readDescription(folder, file) {
  const path = join(folder, file);

  return existsSync(path)
    ? [{ name: relative(ROOT, path), text: readFileSync(path, 'utf8') }]
    : [];
}

function writeDescriptions(application) {
  const options = APPLICATIONS[application];

  if (!options)
    throw new Error(
      `"${application}" is none of ${Object.keys(APPLICATIONS).join(', ')}`,
    );

  const { spec, domain, parts } = options;
  const folders = ['areas', 'contributors']
    .flatMap((kind) => listFolders(join(ROOT, 'libs/domains', domain, kind)))
    .flatMap((library) => parts.map((part) => join(library, part, 'src/spec')));
  const target = join(ROOT, 'dist/api-description', application);

  mkdirSync(target, { recursive: true });

  for (const file of FILES) {
    const [base] = readDescription(join(ROOT, spec), file);

    if (!base) continue;

    const merged = mergeDescriptions(
      base,
      folders.flatMap((folder) => readDescription(folder, file)),
    );

    writeFileSync(join(target, file), merged);
  }
}

for (const application of process.argv.slice(2)) writeDescriptions(application);
