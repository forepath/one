import { MAX_PAGE_LIMIT } from './constants/page-limit.constants';
import { clampOffset, clampPageLimit } from './limits';

/** Clamps a client-supplied `limit` to `[1, MAX_PAGE_LIMIT]` (missing / invalid → `defaultLimit`). */
export function boundedPageLimit(value: unknown, defaultLimit: number, max = MAX_PAGE_LIMIT): number {
  return clampPageLimit(value, { defaultLimit, max });
}

/** Clamps a client-supplied `offset` to `>= 0` (missing / invalid → 0). */
export function boundedPageOffset(value: unknown): number {
  return clampOffset(value);
}
