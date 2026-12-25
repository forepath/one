import { BillingIntervalType } from '../entities/service-plan.entity';

import { chargedPeriods, chargedUnits } from './billing-proration.util';

describe('chargedPeriods', () => {
  const plan = (billingIntervalType: BillingIntervalType, extra = {}) =>
    ({ billingIntervalType, billingIntervalValue: 1, ...extra }) as never;
  const at = (month: number, day: number, hour = 10) => new Date(2026, month - 1, day, hour);
  const subscription = { createdAt: new Date(2025, 0, 1, 10), currentPeriodEnd: at(3, 1) };
  const month = plan(BillingIntervalType.MONTH);

  it('is empty without time and for one-time plans', () => {
    expect(chargedPeriods(month, subscription, at(2, 10), at(2, 1))).toEqual([]);
    expect(chargedPeriods(plan(BillingIntervalType.ONCE), subscription, at(1, 1), at(2, 1))).toEqual([]);
  });

  it('counts whole and partial days of a daily plan', () => {
    const daily = plan(BillingIntervalType.DAY);
    const days = { ...subscription, currentPeriodEnd: at(1, 11) };

    expect(chargedUnits(daily, days, at(1, 1), at(1, 11))).toBeCloseTo(10, 8);
    expect(chargedUnits(daily, days, at(1, 1), at(1, 1, 22))).toBeCloseTo(0.5, 8);
  });

  it('names each period, its share and whether the charge includes its beginning', () => {
    expect(chargedPeriods(month, subscription, at(1, 11), at(2, 15))).toEqual([
      {
        start: at(1, 11),
        end: at(2, 1),
        periodStart: at(1, 1),
        periodEnd: at(2, 1),
        units: expect.closeTo(21 / 31, 5),
        startsPeriod: false,
      },
      {
        start: at(2, 1),
        end: at(2, 15),
        periodStart: at(2, 1),
        periodEnd: at(3, 1),
        units: expect.closeTo(0.5, 5),
        startsPeriod: true,
      },
    ]);
  });

  it('treats a boundary a few minutes off as the same (older tick times)', () => {
    const late = new Date(at(1, 1).getTime() + 3 * 60 * 1000);

    expect(chargedUnits(month, subscription, late, at(3, 1))).toBe(2);
    expect(chargedUnits(month, subscription, at(1, 1), new Date(at(2, 1).getTime() + 3 * 60 * 1000))).toBe(1);
  });

  it('counts on from the current period end when the charge ends later', () => {
    expect(chargedUnits(month, subscription, at(2, 1), at(5, 1))).toBeCloseTo(3, 8);
  });

  it('charges a shorter period by its share after the billing day was changed', () => {
    const moved = { ...subscription, currentPeriodEnd: at(2, 15) };

    expect(
      chargedUnits(plan(BillingIntervalType.MONTH, { billingDayOfMonth: 15 }), moved, at(1, 1), at(2, 15)),
    ).toBeCloseTo(14 / 31 + 1, 5);
  });
});
