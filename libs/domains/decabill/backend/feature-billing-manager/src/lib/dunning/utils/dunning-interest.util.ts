import { CustomerType } from '../../constants/customer-type.constants';
import { roundMoney } from '../../utils/settlement-state.util';
import {
  DE_BASE_RATES,
  DE_BGB_288_SURCHARGE,
  type DatedRate,
  ECB_MRO_RATES,
  EU_LATE_PAYMENT_SURCHARGE,
  halfYearStart,
  rateOn,
  referenceRateForHalfYear,
  withOverride,
} from '../constants/dunning-rates.constants';
import { DunningInterestRule } from '../constants/dunning.constants';

/** Days per year for default interest (German practice: actual days / 365). */
export const INTEREST_DAY_BASIS = 365;

export interface InterestRuleConfig {
  rule: DunningInterestRule;
  /** Agreed rate for {@link DunningInterestRule.FIXED}. */
  fixedRatePercent?: number | null;
  /** Newer reference rate (base rate / ECB rate) entered by the tenant until a release ships it. */
  referenceRateOverride?: DatedRate | null;
}

export interface PrincipalChange {
  /** ISO date from which the principal applies (a payment on day D reduces the principal from D on). */
  effectiveFrom: string;
  principal: number;
}

export interface InterestCalculationInput extends InterestRuleConfig {
  /** Buyer type of the invoice; unknown buyers are treated as consumers (lower statutory rate). */
  customerType: CustomerType | null | undefined;
  /** First day interest accrues (ISO date). */
  startDate: string;
  /** Interest accrues for days before this date (ISO date, exclusive). */
  endDate: string;
  /** Principal at `startDate`. */
  initialPrincipal: number;
  /** Later principal changes (payments, credits, reversals), any order. */
  principalChanges?: PrincipalChange[];
}

export interface InterestSegment {
  from: string;
  /** Inclusive last day. */
  to: string;
  days: number;
  principal: number;
  ratePercent: number;
  amount: number;
}

export interface InterestCalculation {
  amount: number;
  segments: InterestSegment[];
}

const DAY_MS = 86_400_000;

function toUtc(iso: string): number {
  return Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
}

function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Annual default interest rate (percent) for a day, or `null` when no interest applies. */
export function interestRateOn(
  config: InterestRuleConfig,
  customerType: CustomerType | null | undefined,
  isoDate: string,
): number | null {
  const business = customerType === CustomerType.BUSINESS;
  let rate: number | null;

  switch (config.rule) {
    case DunningInterestRule.DE_BGB_288: {
      const base = rateOn(withOverride(DE_BASE_RATES, config.referenceRateOverride ?? null), isoDate);

      rate = base === null ? null : base + (business ? DE_BGB_288_SURCHARGE.business : DE_BGB_288_SURCHARGE.consumer);
      break;
    }

    case DunningInterestRule.EU_LATE_PAYMENT: {
      if (!business) {
        return null;
      }

      const reference = referenceRateForHalfYear(
        withOverride(ECB_MRO_RATES, config.referenceRateOverride ?? null),
        isoDate,
      );

      rate = reference === null ? null : reference + EU_LATE_PAYMENT_SURCHARGE;
      break;
    }

    case DunningInterestRule.FIXED:
      rate =
        config.fixedRatePercent != null && Number.isFinite(config.fixedRatePercent) ? config.fixedRatePercent : null;
      break;
    default:
      return null;
  }

  if (rate === null) {
    return null;
  }

  return Math.max(0, Math.round(rate * 10_000) / 10_000);
}

/** Dates at which the applicable rate may change inside [start, end). */
function rateBoundaries(config: InterestRuleConfig, start: number, end: number): number[] {
  let table: readonly DatedRate[] = [];

  if (config.rule === DunningInterestRule.DE_BGB_288) {
    table = withOverride(DE_BASE_RATES, config.referenceRateOverride ?? null);
  } else if (config.rule === DunningInterestRule.EU_LATE_PAYMENT) {
    // The directive's reference rate changes only at half-year starts.
    const out: number[] = [];
    let cursor = toUtc(halfYearStart(toIso(start)));

    while (cursor < end) {
      const date = new Date(cursor);
      const next = Date.UTC(
        date.getUTCFullYear() + (date.getUTCMonth() >= 6 ? 1 : 0),
        date.getUTCMonth() >= 6 ? 0 : 6,
        1,
      );

      if (next > start && next < end) {
        out.push(next);
      }

      cursor = next;
    }

    return out;
  }

  return table.map((entry) => toUtc(entry.validFrom)).filter((ms) => ms > start && ms < end);
}

/**
 * Default interest on a changing principal: simple interest, actual days / 365, split at rate changes and principal
 * changes. Each segment is rounded to cents; the total is the sum of the rounded segments.
 */
export function calculateDefaultInterest(input: InterestCalculationInput): InterestCalculation {
  const start = toUtc(input.startDate);
  const end = toUtc(input.endDate);

  if (input.rule === DunningInterestRule.OFF || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { amount: 0, segments: [] };
  }

  const changes = [...(input.principalChanges ?? [])]
    .map((c) => ({ at: toUtc(c.effectiveFrom), principal: c.principal }))
    .filter((c) => Number.isFinite(c.at))
    .sort((a, b) => a.at - b.at);
  const principalAt = (ms: number): number => {
    let principal = input.initialPrincipal;

    for (const change of changes) {
      if (change.at <= ms) {
        principal = change.principal;
      } else {
        break;
      }
    }

    return Math.max(0, roundMoney(principal));
  };
  const cuts = new Set<number>([start, end, ...rateBoundaries(input, start, end)]);

  for (const change of changes) {
    if (change.at > start && change.at < end) {
      cuts.add(change.at);
    }
  }

  const points = [...cuts].sort((a, b) => a - b);
  const segments: InterestSegment[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const days = Math.round((to - from) / DAY_MS);
    const principal = principalAt(from);
    const rate = interestRateOn(input, input.customerType, toIso(from));

    if (days <= 0 || principal <= 0 || rate === null || rate <= 0) {
      continue;
    }

    const amount = roundMoney((principal * rate * days) / (100 * INTEREST_DAY_BASIS));
    const last = segments[segments.length - 1];

    // Merge adjacent segments with the same principal and rate (cleaner notices).
    if (last && last.principal === principal && last.ratePercent === rate && toUtc(last.to) + DAY_MS === from) {
      last.to = toIso(to - DAY_MS);
      last.days += days;
      last.amount = roundMoney((principal * rate * last.days) / (100 * INTEREST_DAY_BASIS));
      continue;
    }

    segments.push({ from: toIso(from), to: toIso(to - DAY_MS), days, principal, ratePercent: rate, amount });
  }

  return { amount: roundMoney(segments.reduce((sum, s) => sum + s.amount, 0)), segments };
}

/** ISO date `days` after `isoDate`. */
export function addDaysIso(isoDate: string, days: number): string {
  return toIso(toUtc(isoDate) + days * DAY_MS);
}

/** Whole days from `a` to `b` (ISO dates). */
export function daysBetweenIso(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

export function isoDateOf(value: Date | string): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}
