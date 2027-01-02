import { parse } from 'yaml';

/** Maps whose entries a part may add. Everything else, for example `info`, belongs to the description of the application. */
const SECTIONS = ['paths', 'channels', 'operations', 'components'];
const keyOf = (line) => /^ *([^\s#'"-][^:]*|'[^']+'|"[^"]+"):/.exec(line)?.[1];
const depthOf = (line) => line.length - line.trimStart().length;
const isText = (line) =>
  line.trim() !== '' && !line.trimStart().startsWith('#');

/** First and last line (not included) of an entry below `start`, for example of `schemas` in `components`. */
function findBlock(lines, key, depth, [from, to] = [0, lines.length]) {
  for (let start = from; start < to; start++) {
    if (
      depthOf(lines[start]) !== depth ||
      !isText(lines[start]) ||
      keyOf(lines[start]) !== key
    )
      continue;

    let end = start + 1;

    while (end < to && (!isText(lines[end]) || depthOf(lines[end]) > depth))
      end++;
    while (end > start + 1 && !isText(lines[end - 1])) end--;

    return [start, end];
  }

  return null;
}

function insertEntries(target, part, key, depth, range) {
  const source = findBlock(part, key, depth, range.part);

  if (!source) return;

  const place = findBlock(target, key, depth, range.target);

  if (place)
    target.splice(place[1], 0, ...part.slice(source[0] + 1, source[1]));
  else
    target.splice(
      range.target?.[1] ?? target.length,
      0,
      ...part.slice(...source),
    );
}

/**
 * Puts the API descriptions of areas and contributors into that of the application. Works on the text, so that order,
 * comments and quotes stay as they are. Two entries with the same name are an error.
 *
 * @param {{ name: string, text: string }} base
 * @param {{ name: string, text: string }[]} parts
 * @returns {string}
 */
export function mergeDescriptions(base, parts) {
  const target = base.text.trimEnd().split('\n');
  const owners = new Map();

  const claim = ({ name, text }) => {
    const description = parse(text);

    for (const section of SECTIONS) {
      const groups =
        section === 'components'
          ? (description?.[section] ?? {})
          : { '': description?.[section] ?? {} };

      for (const [group, entries] of Object.entries(groups)) {
        for (const entry of Object.keys(entries ?? {})) {
          const id = [section, group, entry].filter(Boolean).join('.');

          if (owners.has(id))
            throw new Error(
              `"${id}" is described in ${owners.get(id)} and in ${name}`,
            );

          owners.set(id, name);
        }
      }
    }
  };

  claim(base);

  for (const part of parts) {
    claim(part);

    const lines = part.text.trimEnd().split('\n');

    for (const section of SECTIONS) {
      if (section !== 'components') {
        insertEntries(target, lines, section, 0, {});
        continue;
      }

      const source = findBlock(lines, section, 0);

      if (!source) continue;

      if (!findBlock(target, section, 0)) {
        target.push(...lines.slice(...source));
        continue;
      }

      for (const group of Object.keys(parse(part.text).components)) {
        insertEntries(target, lines, group, 2, {
          part: source,
          target: findBlock(target, section, 0),
        });
      }
    }
  }

  const merged = `${target.join('\n')}\n`;
  const missing = findMissingReferences(merged);

  if (missing.length > 0)
    throw new Error(`Nobody describes ${missing.join(', ')}`);

  return merged;
}

/** References to components that do not exist. */
function findMissingReferences(text) {
  const description = parse(text);
  const references = new Set(
    [...text.matchAll(/\$ref:\s*['"]?#\/([^'"\s]+)/g)].map(([, path]) => path),
  );
  const read = (path) =>
    path
      .split('/')
      .map((key) =>
        decodeURIComponent(key).replaceAll('~1', '/').replaceAll('~0', '~'),
      )
      .reduce((value, key) => value?.[key], description);

  return [...references].filter((path) => read(path) === undefined);
}
