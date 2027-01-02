import { formatFiles, logger, readProjectConfiguration, type Tree } from '@nx/devkit';

import { addToRegistration } from '../utils/registration';
import { isKebabCase, type LibraryPlace, partOf, placeOf, readLayout, toPascalCase } from '../utils/structure-layout';
import { FILE_KINDS } from './kinds';
import type { FileGeneratorSchema } from './schema';

function findPlace(tree: Tree, library: string): LibraryPlace {
  const place = placeOf(library.startsWith('libs/') ? library : readProjectConfiguration(tree, library).root);

  if (!place || !tree.exists(`${place.root}/project.json`)) {
    throw new Error(`"${library}" is no library of an area or contributor`);
  }

  return place;
}

/** Classes are named after the file. Jobs and states derive several names from it. */
function classNameOf(kind: string, name: string, ending: string): string {
  if (kind === 'migration') {
    const [timestamp, ...words] = name.split('-');

    return `${toPascalCase(words.join('-'))}${timestamp}`;
  }

  return kind === 'job' ? toPascalCase(name) : toPascalCase(`${name}${ending.replace(/\.ts$/, '')}`);
}

export async function fileGenerator(tree: Tree, options: FileGeneratorSchema): Promise<void> {
  const { kind, topic } = options;
  const definition = Object.hasOwn(FILE_KINDS, kind) ? FILE_KINDS[kind] : undefined;

  if (!definition) {
    throw new Error(`Unknown kind "${kind}". Allowed: ${Object.keys(FILE_KINDS).join(', ')}`);
  }

  for (const word of [options.name, ...(topic ? [topic] : [])]) {
    if (!isKebabCase(word)) {
      throw new Error(`"${word}" has to be written in lower case with hyphens, such as "offer-issue"`);
    }
  }

  const place = findPlace(tree, options.library);
  const layout = readLayout(tree);
  const part = partOf(layout, place.partName);
  const isConsole = part?.scope === 'frontend';

  if (!part?.folders.includes(definition.folder) || definition.part === (isConsole ? 'backend' : 'console')) {
    throw new Error(`A ${kind} does not belong in the part "${place.partName}"`);
  }

  const name = kind === 'migration' ? `${Date.now()}-${options.name}` : options.name;
  const names = { name, key: place.key, className: classNameOf(kind, name, definition.ending), isConsole };
  const folders = [definition.folder, ...(topic ? [topic] : [])];

  if (layout.folders[definition.folder].folderPerItem) {
    folders.push(name);
  }

  const folder = folders.join('/');
  const files = Object.entries(definition.files(names)).map(([ending, content]) => [
    `${folder}/${name}${ending}`,
    content,
  ]);

  if (definition.test) {
    files.push([`${folder}/${name}${definition.ending.replace(/\.ts$/, '.spec.ts')}`, definition.test(names)]);
  }

  for (const [ending, content] of Object.entries(definition.moreTests?.(names) ?? {})) {
    files.push([`${folder}/${name}${ending}`, content]);
  }

  for (const [file] of files) {
    if (tree.exists(`${place.root}/src/${file}`)) {
      throw new Error(`${place.root}/src/${file} already exists`);
    }
  }

  for (const [file, content] of files) {
    tree.write(`${place.root}/src/${file}`, content);
  }

  const registration = part.registration?.[place.kind].replace('{key}', place.key);

  if (definition.registration && registration && !isConsole) {
    const { property, single, name: nameOf } = definition.registration;
    const entered = nameOf ? nameOf(names) : names.className;
    const path = `${place.root}/src/${registration}`;
    const from = `./${folder}/${name}${definition.ending.replace(/\.ts$/, '')}`;
    const changed = addToRegistration(tree.read(path, 'utf-8') ?? '', { property, single, name: entered, from });

    if (changed === undefined) {
      logger.warn(`Enter ${entered} in "${property}" yourself: ${path} keeps this list in another file`);
    } else {
      tree.write(path, changed);
    }
  }

  await formatFiles(tree);
}

export default fileGenerator;
