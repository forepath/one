import { clampOffset, clampPageLimit } from '@forepath/shared/backend/util-security';

/** Upper bound for every client-supplied page size that reaches a database / search query. */
export const MAX_PAGE_LIMIT = 500;

/** Clamps a client-supplied `limit` to `[1, MAX_PAGE_LIMIT]` (missing / invalid → `defaultLimit`). */
export function boundedPageLimit(value: unknown, defaultLimit: number, max = MAX_PAGE_LIMIT): number {
  return clampPageLimit(value, { defaultLimit, max });
}

/** Clamps a client-supplied `offset` to `>= 0` (missing / invalid → 0). */
export function boundedPageOffset(value: unknown): number {
  return clampOffset(value);
}
