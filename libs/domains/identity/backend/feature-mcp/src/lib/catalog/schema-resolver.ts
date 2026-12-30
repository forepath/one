import type { JsonSchema } from './mcp-catalog.types';

/** Nesting depth up to which references are written out; deeper levels only name the type. */
const MAX_DEPTH = 8;
const DROPPED_KEYS = new Set(['example', 'examples', 'xml', 'externalDocs']);

/** Resolve a local JSON pointer (`#/components/schemas/Invoice`) in an API document. */
export function resolvePointer(document: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) {
    return undefined;
  }

  return ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, key)
          ? (node as Record<string, unknown>)[key]
          : undefined,
      document,
    );
}

/**
 * Self-contained copy of a schema: `$ref`s are written out (recursive types and very deep levels become a plain object
 * naming the type), examples are dropped. AI clients cannot follow references into a document they never see.
 */
export function inlineSchema(document: unknown, schema: unknown): JsonSchema | undefined {
  const result = inline(document, schema, [], 0);

  return result && typeof result === 'object' && !Array.isArray(result) ? (result as JsonSchema) : undefined;
}

function inline(document: unknown, node: unknown, stack: readonly string[], depth: number): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => inline(document, item, stack, depth));
  }

  if (!node || typeof node !== 'object') {
    return node;
  }

  const source = node as Record<string, unknown>;
  const ref = source['$ref'];

  if (typeof ref === 'string') {
    const name = ref.split('/').pop() ?? 'object';

    if (stack.includes(ref) || depth >= MAX_DEPTH) {
      return { type: 'object', description: `${name} (not written out here)` };
    }

    const { $ref: _ref, ...siblings } = source;
    const target = resolvePointer(document, ref);

    return inline(document, { ...(target as object | undefined), ...siblings }, [...stack, ref], depth + 1);
  }

  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(source)) {
    if (key === 'properties' && value && typeof value === 'object') {
      // Property names are data: a field called `example` stays.
      result[key] = Object.fromEntries(
        Object.entries(value).map(([name, property]) => [name, inline(document, property, stack, depth)]),
      );
    } else if (!DROPPED_KEYS.has(key)) {
      result[key] = inline(document, value, stack, depth);
    }
  }

  return result;
}
