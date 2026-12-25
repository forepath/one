import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { BillingScheduleService } from '../services/billing-schedule.service';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const schedules = new BillingScheduleService();

export type BillingIntervalPlan = Pick<
  ServicePlanEntity,
  'billingIntervalType' | 'billingIntervalValue' | 'billingDayOfMonth'
>;

export interface FirstBillingPeriod {
  start: Date;
  end: Date;
}

/** Only calendar periods can start in their middle: hourly and daily periods always run in full from the order on. */
function hasCalendarPeriods(plan: BillingIntervalPlan): boolean {
  return (
    plan.billingIntervalType === BillingIntervalType.MONTH || plan.billingIntervalType === BillingIntervalType.YEAR
  );
}

function atDayOfMonth(end: Date, monthsBack: number, day: number): Date {
  const start = new Date(end);

  start.setDate(1);
  start.setMonth(start.getMonth() - monthsBack);
  start.setDate(Math.min(Math.max(day, 1), new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()));

  return start;
}

/** Start of the full billing period that ends at `end` (the counterpart of `BillingScheduleService`). */
export function fullPeriodStart(plan: BillingIntervalPlan, end: Date): Date {
  const value = Math.max(1, Number(plan.billingIntervalValue) || 1);

  switch (plan.billingIntervalType) {
    case BillingIntervalType.HOUR:
      return new Date(end.getTime() - value * HOUR_MS);

    case BillingIntervalType.DAY: {
      const start = new Date(end);

      start.setDate(start.getDate() - value);

      return start;
    }

    case BillingIntervalType.YEAR:
      return atDayOfMonth(end, 12 * value, plan.billingDayOfMonth ?? end.getDate());
    default:
      return atDayOfMonth(end, value, plan.billingDayOfMonth ?? 1);
  }
}

/** Calendar days between two instants (the same time of day on both ends; clock changes and seconds are ignored). */
function daysBetween(from: Date, until: Date): number {
  return Math.max(1, Math.round((until.getTime() - from.getTime()) / DAY_MS));
}

/** Days from `from` to the period end and of the full period; a longer first period counts as one full period. */
export function firstPeriodDays(plan: BillingIntervalPlan, from: Date, end: Date): { days: number; fullDays: number } {
  const fullDays = daysBetween(fullPeriodStart(plan, end), end);

  return { days: Math.min(daysBetween(from, end), fullDays), fullDays };
}

/** When the subscription started: the order, or its confirmation when an administrator had to confirm it. */
export function subscriptionStartedAt(
  subscription: Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt'>,
): Date | undefined {
  const { createdAt, confirmationDecidedAt } = subscription;

  return confirmationDecidedAt && (!createdAt || confirmationDecidedAt > createdAt) ? confirmationDecidedAt : createdAt;
}

/** The period from the start to the first billing date. It is charged by the day; every later period in full. */
export function firstBillingPeriodFrom(plan: BillingIntervalPlan, start: Date): FirstBillingPeriod | null {
  if (!hasCalendarPeriods(plan)) {
    return null;
  }

  const { currentPeriodEnd } = schedules.calculateSchedule(
    plan.billingIntervalType,
    plan.billingIntervalValue,
    plan.billingDayOfMonth,
    start,
  );

  return { start, end: currentPeriodEnd };
}

export function firstBillingPeriodOf(
  plan: BillingIntervalPlan,
  subscription: Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt'>,
): FirstBillingPeriod | null {
  const start = subscriptionStartedAt(subscription);

  return start ? firstBillingPeriodFrom(plan, start) : null;
}
