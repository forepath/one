import { BillingIntervalType } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { BillingScheduleService } from '../services/billing-schedule.service';

import {
  type BillingIntervalPlan,
  firstBillingPeriodOf,
  firstPeriodDays,
  fullPeriodStart,
} from './first-billing-period.util';

const schedules = new BillingScheduleService();
/** Upper bound of periods in one charge (hourly plans that were not billed for more than a year). */
const MAX_PERIODS = 10_000;
/** Billing dates carry no seconds and older ones were a few minutes late: closer instants are the same boundary. */
const BOUNDARY_TOLERANCE_MS = 10 * 60 * 1000;

/** One billing period (or the part of it) that is covered by a charge. */
export interface ChargedPeriod {
  start: Date;
  end: Date;
  /** Beginning of the whole period (earlier than `start` when its first part was charged before). */
  periodStart: Date;
  /** End of the whole period (later than `end` when only a part of it is charged). */
  periodEnd: Date;
  /** Period prices this part costs: 1 for a whole period, 0.5 for half of one. */
  units: number;
  /** The charge includes the beginning of the period (false for the rest of a period charged in two parts). */
  startsPeriod: boolean;
}

type PeriodSubscription = Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt' | 'currentPeriodEnd'>;

const later = (left: Date, right: Date) => (left > right ? left : right);
const earlier = (left: Date, right: Date) => (left < right ? left : right);

function boundaryTolerance(plan: BillingIntervalPlan): number {
  return plan.billingIntervalType === BillingIntervalType.MONTH || plan.billingIntervalType === BillingIntervalType.YEAR
    ? BOUNDARY_TOLERANCE_MS
    : 0;
}

/** The first billing date on or after `until`, counted on from the current period end. */
function periodEndFrom(plan: BillingIntervalPlan, currentPeriodEnd: Date | undefined, until: Date): Date {
  let end = currentPeriodEnd ?? until;

  for (let index = 0; index < MAX_PERIODS && end < until; index += 1) {
    end = schedules.calculateSchedule(
      plan.billingIntervalType,
      plan.billingIntervalValue,
      plan.billingDayOfMonth,
      end,
    ).currentPeriodEnd;
  }

  return end;
}

/**
 * Splits the time span of a charge into the subscription's billing periods. The periods are counted from the current
 * period end, so a part of a period always costs its share of that very period: parts charged separately add up to
 * exactly one period price. The first period costs its days (7 of 31 days for an order on 25 December).
 */
export function chargedPeriods(
  plan: BillingIntervalPlan,
  subscription: PeriodSubscription,
  from: Date,
  until: Date,
): ChargedPeriod[] {
  if (plan.billingIntervalType === BillingIntervalType.ONCE || until <= from) {
    return [];
  }

  const tolerance = boundaryTolerance(plan);
  const periods: ChargedPeriod[] = [];
  /** Adds the part of the period `start` to `end` that lies between `floor` and `until`. */
  const add = (start: Date, end: Date, floor: Date, price: number) => {
    const partStart = later(start, floor);
    const partEnd = earlier(end, until);
    const startsPeriod = partStart.getTime() - start.getTime() <= tolerance;
    const share =
      (end.getTime() - partEnd.getTime() <= tolerance ? end : partEnd).getTime() -
      (startsPeriod ? start : partStart).getTime();

    // The few minutes a tolerated boundary leaves over belong to the neighbouring period.
    if (partEnd.getTime() - partStart.getTime() > tolerance) {
      periods.push({
        start: partStart,
        end: partEnd,
        periodStart: startsPeriod ? partStart : start,
        periodEnd: end,
        units: (price * share) / (end.getTime() - start.getTime()),
        startsPeriod,
      });
    }
  };
  const firstPeriod = firstBillingPeriodOf(plan, subscription);
  const first = firstPeriod && firstPeriod.end.getTime() - from.getTime() > tolerance ? firstPeriod : null;
  const regularFrom = first?.end ?? from;
  let end = periodEndFrom(plan, subscription.currentPeriodEnd, until);

  for (let index = 0; index < MAX_PERIODS && end > regularFrom; index += 1) {
    const start = fullPeriodStart(plan, end);

    if (start < until) {
      add(start, end, regularFrom, 1);
    }

    end = start;
  }

  if (first) {
    const { days, fullDays } = firstPeriodDays(plan, first.start, first.end);

    add(first.start, first.end, from, days / fullDays);
  }

  return periods.reverse();
}

/** Period prices of a time span (see {@link chargedPeriods}). */
export function chargedUnits(
  plan: BillingIntervalPlan,
  subscription: PeriodSubscription,
  from: Date,
  until: Date,
): number {
  return chargedPeriods(plan, subscription, from, until).reduce((sum, period) => sum + period.units, 0);
}

/** Unused part of the current period's price from `from` to its end. */
export function unusedPeriodAmount(
  plan: BillingIntervalPlan,
  subscription: PeriodSubscription,
  fullPeriodPrice: number,
  from: Date,
): number {
  const { currentPeriodEnd: end } = subscription;

  return end ? fullPeriodPrice * chargedUnits(plan, subscription, from, end) : 0;
}
