import type { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, type Observable, pairwise, withLatestFrom } from 'rxjs';

export { formatMinutes } from '@forepath/decabill/frontend/ui-billing-format';

/** ISO date (YYYY-MM-DD) of the first day of the month `monthsBack` months ago (UTC). */
export function monthsAgoIso(monthsBack: number, now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1)).toISOString().slice(0, 10);
}

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** App URL with query parameters (`/administration/billing?inv-q=…`) for data-table row links. */
export function appUrl(path: string, query: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }

  const search = params.toString();

  return search ? `${path}?${search}` : path;
}

/** Runs `callback` after each successful mutation of a facade (`mutating$` true → false without an error). */
export function onMutationSuccess(
  mutating$: Observable<boolean>,
  error$: Observable<string | null | undefined>,
  destroyRef: DestroyRef,
  callback: () => void,
): void {
  mutating$
    .pipe(
      pairwise(),
      filter(([was, now]) => was && !now),
      withLatestFrom(error$),
      filter(([, error]) => !error),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe(() => callback());
}
