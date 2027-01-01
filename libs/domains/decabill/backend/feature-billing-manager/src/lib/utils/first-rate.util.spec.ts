import { chargedUnits } from './billing-proration.util';
import { firstRateAdjustment, firstRateEnd, firstRateOf, subscriptionFirstRate } from './first-rate.util';

describe('first rate', () => {
  const at = (day: string) => new Date(`${day}T10:00:00`);
  const monthly = { billingIntervalType: 'month', billingIntervalValue: 1 } as never;
  const yearly = { billingIntervalType: 'year', billingIntervalValue: 1 } as never;

  it('lasts one interval from the start', () => {
    expect(firstRateEnd(monthly, at('2027-01-28'))).toEqual(at('2027-02-28'));
    expect(firstRateEnd(monthly, at('2027-01-31'))).toEqual(at('2027-02-28'));
    expect(firstRateEnd(yearly, at('2028-02-29'))).toEqual(at('2029-02-28'));
    expect(firstRateEnd({ billingIntervalType: 'day', billingIntervalValue: 7 } as never, at('2027-01-28'))).toEqual(
      at('2027-02-04'),
    );
  });

  it('exists only with a stored price on recurring plans; zero is a price', () => {
    expect(firstRateOf(monthly, null, at('2027-01-01'))).toBeNull();
    expect(firstRateOf(monthly, '', at('2027-01-01'))).toBeNull();
    expect(firstRateOf(monthly, '5', null)).toBeNull();
    expect(
      firstRateOf({ billingIntervalType: 'once', billingIntervalValue: 1 } as never, '5', at('2027-01-01')),
    ).toBeNull();
    expect(firstRateOf(monthly, '0.0000', at('2027-01-01'))?.periodNet).toBe(0);
  });

  it('covers a short starting period and the rest of the first month', () => {
    // Ordered on 25 December, billed on the 1st: 7 days of December, then 24 of the 31 days of January.
    const subscription = { createdAt: at('2026-12-25'), currentPeriodEnd: at('2027-02-01') } as never;
    const rate = firstRateOf(monthly, '10', at('2026-12-25'));
    const charge = (from: string, until: string) =>
      chargedUnits(monthly, subscription, at(from), at(until)) * 31 +
      firstRateAdjustment(monthly, subscription, rate, 31, at(from), at(until));

    expect(charge('2026-12-25', '2027-01-01')).toBeCloseTo((10 * 7) / 31, 6);
    expect(charge('2027-01-01', '2027-02-01')).toBeCloseTo((10 * 24) / 31 + 7, 6);
    // Charged together or in parts: the same amount.
    expect(charge('2026-12-25', '2027-02-01')).toBeCloseTo(
      charge('2026-12-25', '2027-01-01') + charge('2027-01-01', '2027-02-01'),
      6,
    );
  });

  it('changes nothing after the first interval or without a rate', () => {
    const subscription = { createdAt: at('2026-12-01'), currentPeriodEnd: at('2027-03-01') } as never;
    const rate = firstRateOf(monthly, '10', at('2026-12-01'));

    expect(firstRateAdjustment(monthly, subscription, rate, 31, at('2027-02-01'), at('2027-03-01'))).toBe(0);
    expect(firstRateAdjustment(monthly, subscription, null, 31, at('2026-12-01'), at('2027-01-01'))).toBe(0);
  });

  it('starts with the confirmation of a confirmed order', () => {
    expect(
      subscriptionFirstRate(yearly, {
        createdAt: at('2027-01-01'),
        confirmationDecidedAt: at('2027-01-05'),
        firstPeriodNet: '3',
      })?.from,
    ).toEqual(at('2027-01-05'));
  });
});
