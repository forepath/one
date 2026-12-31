import { BillingScheduleService } from './billing-schedule.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';

/**
 * Amounts of subscriptions without a setup fee or a first rate, recorded before the three price rates existed. They
 * must never change: every plan from before the rates is billed exactly like this.
 */
describe('Subscription charges without setup fee and first rate (recorded)', () => {
  const PRICE = 31;
  const DELTA = 10;
  const DAY = 24 * 60 * 60 * 1000;
  const schedules = new BillingScheduleService();
  const intervals = [
    { billingIntervalType: 'hour', billingIntervalValue: 6 },
    { billingIntervalType: 'day', billingIntervalValue: 7 },
    { billingIntervalType: 'month', billingIntervalValue: 1 },
    { billingIntervalType: 'month', billingIntervalValue: 1, billingDayOfMonth: 15 },
    { billingIntervalType: 'month', billingIntervalValue: 3 },
    { billingIntervalType: 'year', billingIntervalValue: 1 },
    { billingIntervalType: 'year', billingIntervalValue: 1, billingDayOfMonth: 1 },
  ];
  const starts = ['2027-01-01', '2027-01-20', '2027-01-31', '2027-02-28'];
  const round = (value: number | undefined) => (value === undefined ? null : Math.round(value * 1e4) / 1e4);
  const cases = intervals.flatMap((interval) =>
    starts.flatMap((start) => [true, false].map((billInAdvance) => ({ interval, start, billInAdvance }))),
  );

  it.each(cases)('$interval from $start (in advance: $billInAdvance)', async ({ interval, start, billInAdvance }) => {
    const plan = { ...interval, billInAdvance } as never;
    const createdAt = new Date(`${start}T10:00:00`);
    const schedule = (from: Date) =>
      schedules.calculateSchedule(
        interval.billingIntervalType as never,
        interval.billingIntervalValue,
        interval.billingDayOfMonth,
        from,
      ).currentPeriodEnd;
    const ends = [schedule(createdAt)];

    for (let index = 0; index < 2; index += 1) ends.push(schedule(ends[index]));

    const later = new Date(ends[2].getTime() + 400 * DAY);
    const setup = (waiting: unknown[] = []) =>
      new SubscriptionChargePeriodService(
        { findLatestBySubscription: jest.fn().mockResolvedValue(null) } as never,
        { findBySubscription: jest.fn().mockResolvedValue([]) } as never,
        {
          findChargedUntil: jest.fn().mockResolvedValue(null),
          findUnbilledPeriodCharges: jest.fn().mockResolvedValue(waiting),
          hasBilledPeriodCharge: jest.fn().mockResolvedValue(false),
        } as never,
      );
    const froms = [createdAt, ends[0], ends[1]];
    const charges = [];

    for (const [index, until] of ends.entries()) {
      const subscription = { id: 'sub-1', createdAt, currentPeriodStart: froms[index], currentPeriodEnd: until };
      const middle = new Date((froms[index].getTime() + until.getTime()) / 2);
      const charge = await setup().resolveChargePeriod(
        subscription as never,
        plan,
        PRICE,
        { from: froms[index], until },
        later,
      );
      const change = await setup(billInAdvance ? [] : [{ billFrom: froms[index], billUntil: until }]).priceChange(
        subscription as never,
        plan,
        DELTA,
        middle,
      );

      charges.push([round(charge?.baseAmount), round(change.adjustmentNet)]);
    }

    expect(charges).toMatchSnapshot();
  });
});
