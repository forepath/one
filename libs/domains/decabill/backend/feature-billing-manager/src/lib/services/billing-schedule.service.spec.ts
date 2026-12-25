import { BillingIntervalType } from '../entities/service-plan.entity';

import { BillingScheduleService, scheduleColumns } from './billing-schedule.service';

describe('BillingScheduleService', () => {
  const service = new BillingScheduleService();

  it('calculates hourly schedule', () => {
    const now = new Date('2024-01-01T00:00:00Z');
    const result = service.calculateSchedule(BillingIntervalType.HOUR, 2, undefined, now);

    expect(result.currentPeriodEnd.getTime()).toBe(now.getTime() + 2 * 60 * 60 * 1000);
  });

  it('calculates day schedule', () => {
    const now = new Date('2024-01-01T00:00:00Z');
    const result = service.calculateSchedule(BillingIntervalType.DAY, 3, undefined, now);

    expect(result.currentPeriodEnd.getUTCDate()).toBe(4);
  });

  it('falls back to last day of month', () => {
    const now = new Date('2024-01-31T00:00:00Z');
    const result = service.calculateSchedule(BillingIntervalType.MONTH, 1, 31, now);

    expect(result.currentPeriodEnd.getUTCDate()).toBeGreaterThan(0);
  });

  it('calculates yearly schedule by calendar years', () => {
    const now = new Date('2024-03-15T10:30:00Z');
    const result = service.calculateSchedule(BillingIntervalType.YEAR, 1, undefined, now);

    expect(result.currentPeriodEnd.getUTCFullYear()).toBe(2025);
    expect(result.currentPeriodEnd.getUTCMonth()).toBe(2);
    expect(result.currentPeriodEnd.getUTCDate()).toBe(15);
    expect(result.nextBillingAt).toEqual(result.currentPeriodEnd);
  });

  it('aligns yearly schedule to billingDayOfMonth when set', () => {
    const now = new Date('2024-01-31T00:00:00Z');
    const result = service.calculateSchedule(BillingIntervalType.YEAR, 1, 31, now);

    expect(result.currentPeriodEnd.getUTCFullYear()).toBe(2025);
    expect(result.currentPeriodEnd.getUTCMonth()).toBe(0);
    expect(result.currentPeriodEnd.getUTCDate()).toBe(31);
  });

  it('supports plans of several months', () => {
    const next = (value: number, day: number | undefined, now: Date) =>
      service.calculateSchedule(BillingIntervalType.MONTH, value, day, now).currentPeriodEnd;

    expect(next(3, undefined, new Date(2026, 11, 25, 10))).toEqual(new Date(2027, 2, 1, 10));
    expect(next(3, 31, new Date(2026, 10, 30, 10))).toEqual(new Date(2027, 1, 28, 10));
    expect(next(12, 15, new Date(2026, 5, 15, 10))).toEqual(new Date(2027, 5, 15, 10));
  });

  it('supports multi-year interval values', () => {
    const now = new Date('2024-06-01T00:00:00Z');
    const result = service.calculateSchedule(BillingIntervalType.YEAR, 2, undefined, now);

    expect(result.currentPeriodEnd.getUTCFullYear()).toBe(2026);
  });

  it('gives one-time plans no period end and no next billing', () => {
    const now = new Date('2026-03-15T10:00:00Z');
    const schedule = new BillingScheduleService().calculateSchedule(BillingIntervalType.ONCE, 1, 15, now);

    expect(schedule).toEqual({ currentPeriodStart: now, currentPeriodEnd: now, nextBillingAt: null, oneTime: true });
    expect(scheduleColumns(schedule)).toEqual({ currentPeriodStart: now, currentPeriodEnd: null, nextBillingAt: null });
  });
});
