import { computed } from '@angular/core';
import {
  fpcRequestErrorMessage as dbPagedListErrorMessage,
  fpcServerList,
  type FpcServerPagingOptions,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

export { dbPagedListErrorMessage };

/** One page request of a list API without totals (`limit` is one more than the page size to detect a next page). */
export interface DbPageRequest {
  search?: string;
  limit: number;
  offset: number;
}

/** `fpcServerList` for list APIs that take only search, limit and offset. */
export function dbPagedList<T>(
  fetch: (request: DbPageRequest) => Observable<T[]>,
  options: FpcServerPagingOptions = {},
) {
  const list = fpcServerList<T>({ ...options, fetch: ({ search, limit, offset }) => fetch({ search, limit, offset }) });

  return { ...list, rows: computed(() => [...list.rows()]) };
}
