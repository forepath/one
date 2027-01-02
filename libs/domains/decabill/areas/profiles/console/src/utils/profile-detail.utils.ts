import type { CurrencyAmount } from '@decabill/profiles-api';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import type { PageTabEntry } from '@forepath/decabill/frontend/util-contributor-host';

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

/** Tabs without a position come last. */
export function sortedPageTabs(tabs: readonly PageTabEntry[]): PageTabEntry[] {
  return [...tabs].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || 0);
}
