import type { SearchKind } from '../types/search-index.types';

/** The part of a query builder that is needed here. */
interface FilterableQuery {
  andWhere(condition: string, parameters: Record<string, unknown>): unknown;
}

/**
 * Looks the text up in the columns of a kind. `joinedColumns` names columns of joined tables for fields of the document,
 * such as the email address of the customer.
 */
export function filterBySearchText(
  query: FilterableQuery,
  { fields, columns = {} }: SearchKind,
  alias: string,
  text: string,
  joinedColumns: Readonly<Record<string, string>> = {},
): void {
  const trimmed = text.trim();
  const conditions = fields.flatMap((field) => {
    const column = joinedColumns[field] || columns[field]?.(alias);

    return column ? [`${column} ILIKE :searchText`] : [];
  });

  if (!trimmed || conditions.length === 0) return;

  query.andWhere(`(${conditions.join(' OR ')})`, { searchText: `%${trimmed}%` });
}
