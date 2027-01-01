import type { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { CurrencyAmount } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { filter, pairwise, withLatestFrom, type Observable } from 'rxjs';

/** Company, else first + last name, else the fallback (number / email). */
export function profileDisplayName(
  profile: { company?: string | null; firstName?: string | null; lastName?: string | null } | null | undefined,
  fallback = '',
): string {
  if (!profile) return fallback;

  const company = profile.company?.trim();

  if (company) return company;

  const person = [profile.firstName, profile.lastName].filter((part) => !!part?.trim()).join(' ');

  return person || fallback;
}

/** Amounts per currency, never summed across currencies (`1.200,00 € / 300,00 $`); `-` when empty. */
export function formatCurrencyAmounts(amounts: readonly CurrencyAmount[] | null | undefined): string {
  if (!amounts?.length) return '-';

  return amounts.map((entry) => formatBillingMoney(entry.amount, entry.currency)).join(' / ');
}

/** `90` → `1 h 30 min`. */
export function formatMinutes(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(minutes ?? 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;

  if (hours === 0) return `${rest} min`;

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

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
