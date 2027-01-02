import type { TenantSearchDocument } from '../types/quick-search.types';

/** Document of a record for the search index. Empty fields are left out. */
export function toSearchDocument(
  entityType: string,
  { id, tenantId }: { id: string; tenantId: string },
  fields: Readonly<Record<string, string | number | null | undefined>>,
): TenantSearchDocument {
  const filled = Object.entries(fields).flatMap(([name, value]) => {
    const clean = typeof value === 'string' ? value.trim() : value;

    return clean === null || clean === undefined || clean === '' ? [] : [[name, clean] as const];
  });

  return { id, tenantId, entityType, ...Object.fromEntries(filled) };
}
