/**
 * Reads YAML that users wrote. The parser is slow for some files (repeated tags, thousands of keys, many references),
 * so everything here runs in a worker thread with a time limit (`ContainerComposeFilesService`); the limits below keep
 * what comes out of a file small (pure; exported for tests).
 */
import { type Document, isScalar, parseDocument, type ScalarTag, type Tags, visit } from 'yaml';

/** Largest compose file, as written by the customer or read from a server. */
export const COMPOSE_FILE_MAX_BYTES = 128 * 1024;

/** The file cannot be read or changed this way (customer-safe message). */
export class ComposeDocumentError extends Error {}

/** The file may be valid, but takes too long to read or becomes too large once its references are resolved. */
export class ComposeTooComplexError extends ComposeDocumentError {
  constructor(message = 'The compose file is too complex') {
    super(message);
  }
}

export class ComposeTooLargeError extends ComposeDocumentError {
  constructor(message = 'The compose file is larger than 128 KiB') {
    super(message);
  }
}

const MAX_ALIASES = 200;
/** Tags and anchors: several on one value take the parser quadratic time. */
const MAX_TAGS_AND_ANCHORS = 500;
/** Values and characters with every reference written out (a file without references cannot reach them). */
const MAX_RESOLVED_VALUES = 100_000;
const MAX_RESOLVED_CHARS = 1024 * 1024;
const INVALID = 'The compose file is not valid YAML';
const TOO_MANY_REFERENCES = 'The compose file uses too many YAML references';
/**
 * File modes such as `0440`: Docker reads them as octal numbers, YAML 1.2 as decimal ones, and they would be written
 * back without the zero.
 */
const LEADING_ZERO_NUMBER: ScalarTag = {
  tag: 'tag:yaml.org,2002:int',
  default: true,
  format: 'LEADING_ZERO',
  test: /^[-+]?0[0-7]+$/,
  identify: (value) => typeof value === 'number' && Number.isInteger(value),
  resolve: (text) => Number.parseInt(text, 8),
  stringify: ({ source, value }) => source ?? String(value),
};

/** Cheap checks before the parser sees the text. */
export function assertReadableYaml(text: string, maxBytes = COMPOSE_FILE_MAX_BYTES): void {
  if (Buffer.byteLength(text) > maxBytes) throw new ComposeTooLargeError();

  let found = 0;

  // `&&` of shell commands is neither a tag nor an anchor.
  for (const _match of text.matchAll(/(?<![^\s,[\]{}:])(?:!|&(?![\s&]))/g)) {
    found += 1;

    if (found > MAX_TAGS_AND_ANCHORS) throw new ComposeTooComplexError();
  }
}

/** Parsed file with its comments; duplicate keys are refused as Docker does. */
export function parseComposeDocument(text: string, maxBytes = COMPOSE_FILE_MAX_BYTES): Document {
  assertReadableYaml(text, maxBytes);

  let document: Document;

  try {
    document = parseDocument(text, {
      merge: true,
      uniqueKeys: false,
      customTags: (tags: Tags) => [LEADING_ZERO_NUMBER, ...tags],
    }) as unknown as Document;
  } catch {
    // Nested too deeply for the parser.
    throw new ComposeDocumentError(INVALID);
  }

  if (document.errors.length > 0) throw new ComposeDocumentError(INVALID);

  let aliases = 0;

  visit(document, {
    Alias: () => {
      aliases += 1;

      if (aliases > MAX_ALIASES) throw new ComposeTooComplexError(TOO_MANY_REFERENCES);
    },
    Map: (_key, map) => {
      const keys = new Set<unknown>();

      for (const { key } of map.items) {
        // A map may merge several others.
        if (!isScalar(key) || key.value === '<<') continue;

        if (keys.has(key.value)) throw new ComposeDocumentError(INVALID);

        keys.add(key.value);
      }
    },
  });

  return document;
}

/** Counts what a value has with every reference written out; stops as soon as it is too much. */
function assertResolvedSize(root: unknown): void {
  const open: unknown[] = [root];
  let values = 0;
  let chars = 0;

  while (open.length > 0) {
    const value = open.pop();

    values += 1;

    if (typeof value === 'string') chars += value.length;
    else if (Array.isArray(value)) for (const entry of value) open.push(entry);
    else if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        chars += key.length;
        open.push(entry);
      }
    }

    if (values + open.length > MAX_RESOLVED_VALUES || chars > MAX_RESOLVED_CHARS) {
      throw new ComposeTooComplexError(TOO_MANY_REFERENCES);
    }
  }
}

let latest: { text: string; value: unknown } | null = null;

/** Content of the file with references and merges resolved (read only: the latest one is kept for the next caller). */
export function readComposeYaml(text: string, maxBytes = COMPOSE_FILE_MAX_BYTES): unknown {
  if (latest?.text === text) return latest.value;

  const document = parseComposeDocument(text, maxBytes);
  let value: unknown;

  try {
    value = document.toJS({ maxAliasCount: 100 });
  } catch {
    throw new ComposeTooComplexError(TOO_MANY_REFERENCES);
  }

  assertResolvedSize(value);
  latest = { text, value };

  return value;
}
