/**
 * Dated reference rates for statutory default interest (no outbound calls; update with releases, newer rates can be
 * added per tenant with `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT` / `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM`).
 *
 * Entries are sorted ascending by `validFrom` (ISO date); an entry applies from its date until the next entry.
 */
export interface DatedRate {
  validFrom: string;
  percent: number;
}

/**
 * Basiszinssatz § 247 BGB (Deutsche Bundesbank, changes only on 1 January / 1 July).
 * Source: https://www.bundesbank.de/de/bundesbank/basiszinssatz-nach---247-bgb-607820 (status 2026-07-01).
 */
export const DE_BASE_RATES: readonly DatedRate[] = [
  { validFrom: '2016-07-01', percent: -0.88 },
  { validFrom: '2023-01-01', percent: 1.62 },
  { validFrom: '2023-07-01', percent: 3.12 },
  { validFrom: '2024-01-01', percent: 3.62 },
  { validFrom: '2024-07-01', percent: 3.37 },
  { validFrom: '2025-01-01', percent: 2.27 },
  { validFrom: '2025-07-01', percent: 1.27 },
  { validFrom: '2026-01-01', percent: 1.27 },
  { validFrom: '2026-07-01', percent: 1.52 },
];

/**
 * ECB main refinancing operations fixed rate. Late Payment Directive 2011/7/EU Art. 2(6): the reference rate of a
 * half-year is the rate in force on its first calendar day (see {@link referenceRateForHalfYear}).
 * Source: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html
 */
export const ECB_MRO_RATES: readonly DatedRate[] = [
  { validFrom: '2016-03-16', percent: 0 },
  { validFrom: '2022-07-27', percent: 0.5 },
  { validFrom: '2022-09-14', percent: 1.25 },
  { validFrom: '2022-11-02', percent: 2 },
  { validFrom: '2022-12-21', percent: 2.5 },
  { validFrom: '2023-02-08', percent: 3 },
  { validFrom: '2023-03-22', percent: 3.5 },
  { validFrom: '2023-05-10', percent: 3.75 },
  { validFrom: '2023-06-21', percent: 4 },
  { validFrom: '2023-08-02', percent: 4.25 },
  { validFrom: '2023-09-20', percent: 4.5 },
  { validFrom: '2024-06-12', percent: 4.25 },
  { validFrom: '2024-09-18', percent: 3.65 },
  { validFrom: '2024-10-23', percent: 3.4 },
  { validFrom: '2024-12-18', percent: 3.15 },
  { validFrom: '2025-02-05', percent: 2.9 },
  { validFrom: '2025-03-12', percent: 2.65 },
  { validFrom: '2025-04-23', percent: 2.4 },
  { validFrom: '2025-06-11', percent: 2.15 },
  { validFrom: '2026-06-17', percent: 2.4 },
  { validFrom: '2026-09-16', percent: 2.65 },
];

/** Percentage points above the reference rate. */
export const DE_BGB_288_SURCHARGE = { consumer: 5, business: 9 } as const;
export const EU_LATE_PAYMENT_SURCHARGE = 8;

/** Rate of a dated table on an ISO date (`null` before the first entry). */
export function rateOn(table: readonly DatedRate[], isoDate: string): number | null {
  let current: number | null = null;

  for (const entry of table) {
    if (entry.validFrom <= isoDate) {
      current = entry.percent;
    } else {
      break;
    }
  }

  return current;
}

/** First day of the half-year containing `isoDate` (YYYY-01-01 or YYYY-07-01). */
export function halfYearStart(isoDate: string): string {
  const year = isoDate.slice(0, 4);
  const month = Number(isoDate.slice(5, 7));

  return month <= 6 ? `${year}-01-01` : `${year}-07-01`;
}

/** Reference rate of the half-year containing `isoDate`: the rate in force on the half-year's first day. */
export function referenceRateForHalfYear(table: readonly DatedRate[], isoDate: string): number | null {
  return rateOn(table, halfYearStart(isoDate));
}

/** Table with an extra (override) entry merged in; an entry with the same date is replaced. */
export function withOverride(table: readonly DatedRate[], override: DatedRate | null): readonly DatedRate[] {
  if (!override) {
    return table;
  }

  return [...table.filter((entry) => entry.validFrom !== override.validFrom), override].sort((a, b) =>
    a.validFrom.localeCompare(b.validFrom),
  );
}
