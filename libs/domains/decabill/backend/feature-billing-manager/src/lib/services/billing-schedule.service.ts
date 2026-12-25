import { Injectable } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';

export interface BillingSchedule {
  currentPeriodStart: Date;
  /** One-time plans: equal to the start (there is no period); store null on the subscription. */
  currentPeriodEnd: Date;
  /** Null for one-time plans: they are never billed again. */
  nextBillingAt: Date | null;
  /** `once` interval: charged a single time at activation. */
  oneTime: boolean;
}

/** Subscription columns of a schedule (one-time plans have no period end and no next billing). */
export function scheduleColumns(schedule: BillingSchedule): {
  currentPeriodStart: Date;
  currentPeriodEnd: Date | undefined;
  nextBillingAt: Date | undefined;
} {
  return {
    currentPeriodStart: schedule.currentPeriodStart,
    currentPeriodEnd: schedule.oneTime ? (null as unknown as undefined) : schedule.currentPeriodEnd,
    nextBillingAt: schedule.nextBillingAt ?? (null as unknown as undefined),
  };
}

@Injectable()
export class BillingScheduleService {
  calculateSchedule(
    intervalType: BillingIntervalType,
    intervalValue: number,
    billingDayOfMonth: number | undefined,
    now: Date = new Date(),
  ): BillingSchedule {
    const periodStart = new Date(now);
    let periodEnd: Date;

    if (intervalType === BillingIntervalType.ONCE) {
      return { currentPeriodStart: periodStart, currentPeriodEnd: periodStart, nextBillingAt: null, oneTime: true };
    }

    if (intervalType === BillingIntervalType.HOUR) {
      periodEnd = new Date(periodStart.getTime() + intervalValue * 60 * 60 * 1000);
    } else if (intervalType === BillingIntervalType.DAY) {
      periodEnd = new Date(periodStart);
      periodEnd.setDate(periodEnd.getDate() + intervalValue);
    } else if (intervalType === BillingIntervalType.YEAR) {
      periodEnd = this.nextYearlyDate(periodStart, intervalValue, billingDayOfMonth);
    } else {
      const targetDay = billingDayOfMonth ?? 1;

      periodEnd = this.nextMonthlyDate(periodStart, Math.max(1, Number(intervalValue) || 1), targetDay);
    }

    return {
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      nextBillingAt: periodEnd,
      oneTime: false,
    };
  }

  private nextMonthlyDate(reference: Date, months: number, dayOfMonth: number): Date {
    const year = reference.getFullYear();
    const month = reference.getMonth();
    const nextMonthDate = new Date(year, month + months, 1, reference.getHours(), reference.getMinutes(), 0, 0);
    const daysInMonth = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, 0).getDate();
    const safeDay = Math.min(Math.max(dayOfMonth, 1), daysInMonth);

    return new Date(
      nextMonthDate.getFullYear(),
      nextMonthDate.getMonth(),
      safeDay,
      reference.getHours(),
      reference.getMinutes(),
      0,
      0,
    );
  }

  private nextYearlyDate(reference: Date, intervalValue: number, billingDayOfMonth: number | undefined): Date {
    const years = Math.max(1, intervalValue);
    const target = new Date(reference);

    target.setFullYear(target.getFullYear() + years);

    if (billingDayOfMonth != null) {
      const daysInMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      const safeDay = Math.min(Math.max(billingDayOfMonth, 1), daysInMonth);

      target.setDate(safeDay);
      target.setHours(reference.getHours(), reference.getMinutes(), 0, 0);
    }

    return target;
  }
}
