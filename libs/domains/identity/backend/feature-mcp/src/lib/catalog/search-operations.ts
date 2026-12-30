import type { McpOperation } from './mcp-catalog.types';

/** More words do not make a search better, only slower. */
export const MCP_SEARCH_MAX_TERMS = 12;

const SCORE = { id: 5, summary: 4, area: 3, path: 2, description: 1 } as const;

type SearchField = readonly [words: readonly string[], weight: number];

/** Words of an operation never change: split them once. */
const searchFields = new WeakMap<McpOperation, readonly SearchField[]>();

/** Lower-case words of a text; camelCase and paths are split, plural `s` is ignored. */
export function toSearchTerms(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 ? word.replace(/ies$/, 'y').replace(/s$/, '') : word));
}

/** Operations matching the query, best first. Without a query everything is returned in catalog order. */
export function rankOperations(operations: readonly McpOperation[], query: string | undefined): McpOperation[] {
  const terms = [...new Set(toSearchTerms(query ?? ''))].slice(0, MCP_SEARCH_MAX_TERMS);

  if (terms.length === 0) {
    return [...operations];
  }

  return operations
    .map((operation) => ({ operation, ...score(operation, terms) }))
    .filter((entry) => entry.matched > 0)
    .sort(
      (a, b) =>
        b.matched - a.matched ||
        b.points - a.points ||
        a.operation.id.length - b.operation.id.length ||
        a.operation.id.localeCompare(b.operation.id),
    )
    .map((entry) => entry.operation);
}

function fieldsOf(operation: McpOperation): readonly SearchField[] {
  let fields = searchFields.get(operation);

  if (!fields) {
    fields = [
      [toSearchTerms(operation.id), SCORE.id],
      [toSearchTerms(operation.summary), SCORE.summary],
      [toSearchTerms(operation.area), SCORE.area],
      [toSearchTerms(operation.type === 'request' ? (operation.path ?? '') : ''), SCORE.path],
      [toSearchTerms(operation.description ?? ''), SCORE.description],
    ];
    searchFields.set(operation, fields);
  }

  return fields;
}

function score(operation: McpOperation, terms: readonly string[]): { matched: number; points: number } {
  const fields = fieldsOf(operation);
  let matched = 0;
  let points = 0;

  for (const term of terms) {
    const best = Math.max(
      ...fields.map(([words, weight]) =>
        words.includes(term) ? weight * 2 : words.some((word) => word.startsWith(term)) ? weight : 0,
      ),
    );

    if (best > 0) {
      matched += 1;
      points += best;
    }
  }

  return { matched, points };
}
