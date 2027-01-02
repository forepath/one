import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

/** Segments that would reach `Object.prototype` instead of a key of the configuration. */
const UNSAFE_SEGMENTS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const segmentsOf = (path: string): string[] => path.split('.');

export function isPlainObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The objects of a list. Anything else counts as an empty list. */
export function plainObjects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isPlainObject) : [];
}

export function valuesEqual(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

/** Value below a path like `mcp.servers`. */
export function readPath(root: JsonObject, path: string): unknown {
  let current: unknown = root;

  for (const segment of segmentsOf(path)) {
    if (!isPlainObject(current)) return undefined;

    current = current[segment];
  }

  return current;
}

/** Sets the value below a path in the object itself. `undefined` removes it. */
export function writePath(target: JsonObject, path: string, value: unknown): void {
  const segments = segmentsOf(path);

  if (segments.some((segment) => UNSAFE_SEGMENTS.has(segment))) return;

  const leaf = segments.pop() as string;
  let cursor = target;

  for (const segment of segments) {
    if (!isPlainObject(cursor[segment])) cursor[segment] = {};

    cursor = cursor[segment] as JsonObject;
  }

  if (value === undefined) delete cursor[leaf];
  else cursor[leaf] = value as never;
}

/** A copy with the value below the path. Objects that become empty are left out. */
export function withPath(root: JsonObject, path: string, value: unknown): JsonObject {
  if (segmentsOf(path).some((segment) => UNSAFE_SEGMENTS.has(segment))) return root;

  const copy = structuredClone(root);

  writePath(copy, path, value);
  removeEmptyObjects(copy);

  return copy;
}

/** A copy without the value below the path, or the object itself where there is nothing. */
export function withoutPath(root: JsonObject, path: string): JsonObject {
  const parent = path.includes('.') ? readPath(root, path.slice(0, path.lastIndexOf('.'))) : root;

  return isPlainObject(parent) ? withPath(root, path, undefined) : root;
}

function removeEmptyObjects(node: JsonObject): void {
  for (const [key, value] of Object.entries(node)) {
    if (!isPlainObject(value)) continue;

    removeEmptyObjects(value);

    if (Object.keys(value).length === 0) delete node[key];
  }
}
