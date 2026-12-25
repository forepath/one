import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';

import { chargedUnits, unusedPeriodAmount } from './billing-proration.util';
import { firstBillingPeriodFrom, firstBillingPeriodOf, firstPeriodDays } from './first-billing-period.util';

const at = (day: string, time = '10:20:30') => new Date(`${day}T${time}`);
const planOf = (type: BillingIntervalType, extra: Partial<ServicePlanEntity> = {}) =>
  ({ billingIntervalType: type, billingIntervalValue: 1, ...extra }) as ServicePlanEntity;
const month = planOf(BillingIntervalType.MONTH);

describe('first billing period', () => {
  const days = (plan: ServicePlanEntity, start: string) => {
    const period = firstBillingPeriodFrom(plan, at(start))!;

    return firstPeriodDays(plan, period.start, period.end);
  };

  it.each([
    ['an order on 25 December', month, '2026-12-25', 7, 31],
    ['an order on the first', month, '2027-01-01', 31, 31],
    ['an order on the last day', month, '2027-01-31', 1, 31],
    ['a short month', month, '2027-02-15', 14, 28],
    ['a month with a clock change', month, '2027-03-10', 22, 31],
    ['a plan of three months', planOf(BillingIntervalType.MONTH, { billingIntervalValue: 3 }), '2026-12-25', 66, 90],
    ['an own billing day', planOf(BillingIntervalType.MONTH, { billingDayOfMonth: 15 }), '2026-12-20', 26, 31],
    // Longer than a month: never more than one full period.
    ['a longer first period', planOf(BillingIntervalType.MONTH, { billingDayOfMonth: 15 }), '2026-12-05', 31, 31],
    [
      'a billing day the month does not have',
      planOf(BillingIntervalType.MONTH, { billingDayOfMonth: 31 }),
      '2027-01-31',
      28,
      28,
    ],
    ['a yearly plan', planOf(BillingIntervalType.YEAR), '2026-12-25', 365, 365],
    [
      'a yearly plan with a billing day',
      planOf(BillingIntervalType.YEAR, { billingDayOfMonth: 1 }),
      '2026-12-25',
      341,
      365,
    ],
  ])('counts the days of %s', (_name, plan, start, expected, full) => {
    expect(days(plan, start)).toEqual({ days: expected, fullDays: full });
  });

  it('exists for calendar periods only', () => {
    for (const type of [BillingIntervalType.HOUR, BillingIntervalType.DAY, BillingIntervalType.ONCE]) {
      expect(firstBillingPeriodFrom(planOf(type), at('2026-12-25'))).toBeNull();
    }
  });

  it('starts with the confirmation of an order that needed one', () => {
    const period = firstBillingPeriodOf(month, {
      createdAt: at('2026-12-20'),
      confirmationDecidedAt: at('2027-01-10'),
    });

    expect(period?.start).toEqual(at('2027-01-10'));
    expect(period?.end).toEqual(at('2027-02-01', '10:20:00'));
  });

  describe('prices', () => {
    const start = at('2026-12-25');
    const firstEnd = at('2027-01-01', '10:20:00');
    const subscription = { createdAt: start, currentPeriodEnd: at('2027-02-01', '10:20:00') };
    const price = (from: Date, until: Date) => 31 * chargedUnits(month, subscription, from, until);

    it('charges the first period by the day and later periods in full', () => {
      expect(price(start, firstEnd)).toBeCloseTo(7, 5);
      expect(price(firstEnd, at('2027-02-01', '10:20:00'))).toBeCloseTo(31, 5);
      expect(price(start, at('2027-02-01', '10:20:00'))).toBeCloseTo(38, 5);
    });

    it('charges a part of a period by its share, so parts add up to the whole', () => {
      expect(price(at('2027-01-11', '10:20:00'), at('2027-02-01', '10:20:00'))).toBeCloseTo(21, 5);
      expect(price(start, at('2026-12-28')) + price(at('2026-12-28'), firstEnd)).toBeCloseTo(7, 5);
    });

    it('refunds the unused days of what the period cost', () => {
      expect(
        unusedPeriodAmount(month, { createdAt: start, currentPeriodEnd: firstEnd }, 31, at('2026-12-28')),
      ).toBeCloseTo(4, 2);
      expect(unusedPeriodAmount(month, subscription, 31, at('2027-01-11', '10:20:00'))).toBeCloseTo(21, 5);
      expect(unusedPeriodAmount(month, subscription, 31, at('2027-02-02'))).toBe(0);
    });
  });
});
