import type { SearchIdsLookup } from '../types/search-index.types';

/**
 * Reads the records of a lookup and keeps the order of the hits. `null`: the caller asks the database itself, because
 * the index did not answer or knows nothing. It can lack new records and does not find parts of numbers.
 */
export async function loadBySearchIds<T extends { id: string }>(
  lookup: SearchIdsLookup,
  load: (ids: string[]) => Promise<T[]>,
): Promise<{ items: T[]; total: number } | null> {
  if (!lookup) return null;

  // A page behind the last hit stays empty.
  if (lookup.ids.length === 0) return lookup.total === 0 ? null : { items: [], total: lookup.total };

  const byId = new Map((await load(lookup.ids)).map((item) => [item.id, item]));

  return { items: lookup.ids.flatMap((id) => byId.get(id) ?? []), total: lookup.total };
}
