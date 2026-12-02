import { CustomerType } from '../../constants/customer-type.constants';
import {
  halfYearStart,
  rateOn,
  DE_BASE_RATES,
  referenceRateForHalfYear,
  ECB_MRO_RATES,
} from '../constants/dunning-rates.constants';
import { DunningInterestRule } from '../constants/dunning.constants';

import { addDaysIso, calculateDefaultInterest, daysBetweenIso, interestRateOn } from './dunning-interest.util';

describe('dunning rate tables', () => {
  it('resolves the § 247 BGB base rate by date', () => {
    expect(rateOn(DE_BASE_RATES, '2026-06-30')).toBe(1.27);
    expect(rateOn(DE_BASE_RATES, '2026-07-01')).toBe(1.52);
    expect(rateOn(DE_BASE_RATES, '2020-03-01')).toBe(-0.88);
    expect(rateOn(DE_BASE_RATES, '2010-01-01')).toBeNull();
  });

  it('uses the ECB rate in force on the first day of the half-year', () => {
    expect(halfYearStart('2026-09-30')).toBe('2026-07-01');
    // 2.40 from 2026-06-17 is in force on 2026-07-01; the September hike only counts from 2027-01-01.
    expect(referenceRateForHalfYear(ECB_MRO_RATES, '2026-11-01')).toBe(2.4);
    expect(referenceRateForHalfYear(ECB_MRO_RATES, '2026-03-01')).toBe(2.15);
  });
});

describe('interestRateOn', () => {
  it('applies § 288 BGB surcharges by customer type', () => {
    const config = { rule: DunningInterestRule.DE_BGB_288 };

    expect(interestRateOn(config, CustomerType.CONSUMER, '2026-08-01')).toBe(6.52);
    expect(interestRateOn(config, CustomerType.BUSINESS, '2026-08-01')).toBe(10.52);
    // Unknown buyers get the lower consumer rate.
    expect(interestRateOn(config, null, '2026-08-01')).toBe(6.52);
  });

  it('limits the EU directive rule to business debtors', () => {
    const config = { rule: DunningInterestRule.EU_LATE_PAYMENT };

    expect(interestRateOn(config, CustomerType.BUSINESS, '2026-08-01')).toBe(10.4);
    expect(interestRateOn(config, CustomerType.CONSUMER, '2026-08-01')).toBeNull();
  });

  it('uses the agreed rate and the tenant override', () => {
    expect(interestRateOn({ rule: DunningInterestRule.FIXED, fixedRatePercent: 4 }, null, '2026-08-01')).toBe(4);
    expect(interestRateOn({ rule: DunningInterestRule.FIXED }, null, '2026-08-01')).toBeNull();
    expect(
      interestRateOn(
        { rule: DunningInterestRule.DE_BGB_288, referenceRateOverride: { validFrom: '2027-01-01', percent: 2 } },
        CustomerType.CONSUMER,
        '2027-02-01',
      ),
    ).toBe(7);
    expect(interestRateOn({ rule: DunningInterestRule.OFF }, null, '2026-08-01')).toBeNull();
  });
});

describe('calculateDefaultInterest', () => {
  it('computes simple interest over actual days / 365', () => {
    const result = calculateDefaultInterest({
      rule: DunningInterestRule.DE_BGB_288,
      customerType: CustomerType.BUSINESS,
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      initialPrincipal: 1000,
    });

    // 1000 * 10.52 % * 30 / 365 = 8.6466
    expect(result.amount).toBe(8.65);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({ from: '2026-08-01', to: '2026-08-30', days: 30, ratePercent: 10.52 });
  });

  it('splits at base-rate changes', () => {
    const result = calculateDefaultInterest({
      rule: DunningInterestRule.DE_BGB_288,
      customerType: CustomerType.CONSUMER,
      startDate: '2026-06-21',
      endDate: '2026-07-11',
      initialPrincipal: 365,
    });

    expect(result.segments.map((s) => [s.from, s.days, s.ratePercent])).toEqual([
      ['2026-06-21', 10, 6.27],
      ['2026-07-01', 10, 6.52],
    ]);
    expect(result.amount).toBe(0.63 + 0.65);
  });

  it('follows principal changes and stops at zero principal', () => {
    const result = calculateDefaultInterest({
      rule: DunningInterestRule.FIXED,
      fixedRatePercent: 10,
      customerType: null,
      startDate: '2026-01-01',
      endDate: '2026-03-01',
      initialPrincipal: 365,
      principalChanges: [
        { effectiveFrom: '2026-02-01', principal: 0 },
        { effectiveFrom: '2026-01-11', principal: 182.5 },
      ],
    });

    expect(result.segments.map((s) => [s.from, s.to, s.principal])).toEqual([
      ['2026-01-01', '2026-01-10', 365],
      ['2026-01-11', '2026-01-31', 182.5],
    ]);
    expect(result.amount).toBe(1 + 1.05);
  });

  it('returns nothing for off rules or empty periods', () => {
    expect(
      calculateDefaultInterest({
        rule: DunningInterestRule.OFF,
        customerType: null,
        startDate: '2026-01-01',
        endDate: '2026-02-01',
        initialPrincipal: 100,
      }).amount,
    ).toBe(0);
    expect(
      calculateDefaultInterest({
        rule: DunningInterestRule.FIXED,
        fixedRatePercent: 5,
        customerType: null,
        startDate: '2026-02-01',
        endDate: '2026-02-01',
        initialPrincipal: 100,
      }).amount,
    ).toBe(0);
  });

  it('splits EU directive interest at half-year starts', () => {
    const result = calculateDefaultInterest({
      rule: DunningInterestRule.EU_LATE_PAYMENT,
      customerType: CustomerType.BUSINESS,
      startDate: '2026-06-01',
      endDate: '2026-08-01',
      initialPrincipal: 1000,
    });

    expect(result.segments.map((s) => [s.from, s.ratePercent])).toEqual([
      ['2026-06-01', 10.15],
      ['2026-07-01', 10.4],
    ]);
  });
});

describe('date helpers', () => {
  it('adds and diffs ISO dates', () => {
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetweenIso('2026-12-30', '2027-01-02')).toBe(3);
  });
});
