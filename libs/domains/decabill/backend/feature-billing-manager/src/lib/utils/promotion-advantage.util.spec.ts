import {
  PromotionAdvantageType,
  PromotionProductScope,
  type FixedAmountAdvantageConfig,
  type FreeBillingPeriodsAdvantageConfig,
  type FreeDaysAdvantageConfig,
} from '../constants/promotion.constants';

import {
  buildActivePromotionDisplay,
  buildAdvantageAmounts,
  buildAdvantageSummary,
  calculatePromotionOverlapDiscount,
  computeBenefitWindow,
  estimateArticleDiscounts,
  estimatePlanFirstPeriodDiscount,
  isArticleEligible,
  isPlanEligible,
  normalizePromotionCode,
  PROMOTION_VALIDATION_REDEEM_MAX_DRIFT_MS,
  resolvePlanScope,
  resolveValidatedBenefitStart,
  roundMoney,
  validateAdvantageConfig,
} from './promotion-advantage.util';

describe('normalizePromotionCode', () => {
  it('trims and uppercases codes', () => {
    expect(normalizePromotionCode(' save10 ')).toBe('SAVE10');
  });
});

describe('isPlanEligible', () => {
  it('allows all plans when no restriction is configured', () => {
    expect(isPlanEligible({ applicablePlanIds: null } as never, 'plan-1')).toBe(true);
  });

  it('checks applicable plan ids', () => {
    expect(isPlanEligible({ applicablePlanIds: ['plan-1'] } as never, 'plan-1')).toBe(true);
    expect(isPlanEligible({ applicablePlanIds: ['plan-2'] } as never, 'plan-1')).toBe(false);
  });
});

describe('buildAdvantageSummary', () => {
  it('formats each advantage type', () => {
    expect(
      buildAdvantageSummary({
        advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
        advantageConfig: { amountNet: 10 } satisfies FixedAmountAdvantageConfig,
      } as never),
    ).toBe('10.00 EUR credit');
    expect(
      buildAdvantageSummary({
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 3 } satisfies FreeDaysAdvantageConfig,
      } as never),
    ).toBe('3 days free');
    expect(
      buildAdvantageSummary({
        advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS,
        advantageConfig: { periods: 2 } satisfies FreeBillingPeriodsAdvantageConfig,
      } as never),
    ).toBe('2 billing periods free');
  });

  it('uses the singular for one day / one billing period', () => {
    expect(
      buildAdvantageSummary({
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 1 } satisfies FreeDaysAdvantageConfig,
      } as never),
    ).toBe('1 day free');
    expect(
      buildAdvantageSummary({
        advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS,
        advantageConfig: { periods: 1 } satisfies FreeBillingPeriodsAdvantageConfig,
      } as never),
    ).toBe('1 billing period free');
  });
});

describe('computeBenefitWindow', () => {
  const now = new Date('2026-01-01T00:00:00Z');

  it('computes windows for each advantage type', () => {
    expect(
      computeBenefitWindow(
        {
          advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
          advantageConfig: { amountNet: 15 },
        } as never,
        now,
      ),
    ).toEqual({ benefitStartsAt: now, remainingAmountNet: 15 });

    const freeDays = computeBenefitWindow(
      {
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 2 },
      } as never,
      now,
    );

    expect(freeDays.benefitEndsAt?.toISOString()).toBe('2026-01-03T00:00:00.000Z');

    expect(
      computeBenefitWindow(
        {
          advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS,
          advantageConfig: { periods: 1 },
        } as never,
        now,
      ),
    ).toEqual({ benefitStartsAt: now, remainingBillingPeriods: 1 });
  });
});

describe('validateAdvantageConfig', () => {
  it('accepts valid configs and coerces string numbers from form controls', () => {
    const fixed = { amountNet: '10' as unknown as number };
    const days = { days: '3' as unknown as number };
    const periods = { periods: '2' as unknown as number };

    expect(() => validateAdvantageConfig(PromotionAdvantageType.FIXED_AMOUNT_NET, fixed)).not.toThrow();
    expect(fixed.amountNet).toBe(10);
    expect(() => validateAdvantageConfig(PromotionAdvantageType.FREE_DAYS, days)).not.toThrow();
    expect(days.days).toBe(3);
    expect(() => validateAdvantageConfig(PromotionAdvantageType.FREE_BILLING_PERIODS, periods)).not.toThrow();
    expect(periods.periods).toBe(2);
  });

  it('rejects invalid configs', () => {
    expect(() => validateAdvantageConfig(PromotionAdvantageType.FIXED_AMOUNT_NET, { amountNet: 0 })).toThrow(
      'Fixed amount must be greater than zero',
    );
    expect(() => validateAdvantageConfig(PromotionAdvantageType.FREE_DAYS, { days: 0 })).toThrow(
      'Free days must be a positive integer',
    );
    expect(() => validateAdvantageConfig('unknown' as PromotionAdvantageType, {} as never)).toThrow(
      'Unsupported advantage type',
    );
  });
});

describe('buildAdvantageAmounts', () => {
  it('returns the structured values of the advantage type only', () => {
    expect(
      buildAdvantageAmounts({
        advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
        advantageConfig: { amountNet: 5 } as FixedAmountAdvantageConfig,
      } as never),
    ).toEqual({ amountNet: 5, currency: 'EUR' });
    expect(
      buildAdvantageAmounts({
        advantageType: PromotionAdvantageType.FREE_DAYS,
        advantageConfig: { days: 14 } as FreeDaysAdvantageConfig,
      } as never),
    ).toEqual({ days: 14 });
    expect(
      buildAdvantageAmounts({
        advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS,
        advantageConfig: { periods: 1 } as FreeBillingPeriodsAdvantageConfig,
      } as never),
    ).toEqual({ periods: 1 });
  });
});

describe('buildActivePromotionDisplay', () => {
  it('maps redemption display fields', () => {
    const display = buildActivePromotionDisplay({
      codeSnapshot: 'SAVE10',
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      benefitEndsAt: new Date('2026-02-01T00:00:00Z'),
      remainingAmountNet: '25.0000',
      remainingBillingPeriods: 2,
      promotion: {
        advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
        advantageConfig: { amountNet: 25 },
      },
    } as never);

    expect(display.remainingMonetaryNet).toBe(25);
    expect(display.remainingPeriods).toBe(2);
    expect(display.advantageLabel).toContain('credit');
  });
});

describe('roundMoney', () => {
  it('rounds to two decimals', () => {
    expect(roundMoney(10.556)).toBe(10.56);
  });
});

describe('resolveValidatedBenefitStart', () => {
  it('returns validated start when within drift window', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    const validated = new Date('2026-01-01T11:50:00Z');

    expect(resolveValidatedBenefitStart(validated.toISOString(), now).toISOString()).toBe(validated.toISOString());
  });

  it('falls back to now when validated start is stale', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    const validated = new Date(now.getTime() - PROMOTION_VALIDATION_REDEEM_MAX_DRIFT_MS - 1_000);

    expect(resolveValidatedBenefitStart(validated.toISOString(), now)).toEqual(now);
  });
});

describe('calculatePromotionOverlapDiscount', () => {
  it('returns zero when charge period has no duration', () => {
    const date = new Date('2024-01-01T00:00:00Z');

    expect(calculatePromotionOverlapDiscount(100, date, date, date, new Date('2024-01-02T00:00:00Z'))).toBe(0);
  });

  it('prorates discount by overlap with the benefit window', () => {
    const chargeStart = new Date('2024-01-01T00:00:00Z');
    const chargeEnd = new Date('2024-01-31T00:00:00Z');
    const benefitStart = new Date('2024-01-01T00:00:00Z');
    const benefitEnd = new Date('2024-01-02T00:00:00Z');

    expect(calculatePromotionOverlapDiscount(126.39, chargeStart, chargeEnd, benefitStart, benefitEnd)).toBe(4.21);
  });
});

describe('fixed amounts in other currencies', () => {
  const fixed = {
    advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET,
    advantageConfig: { amountNet: 10 } as FixedAmountAdvantageConfig,
  } as never;

  it('keeps the EUR defaults unchanged', () => {
    expect(buildAdvantageSummary(fixed)).toBe('10.00 EUR credit');
    expect(buildAdvantageAmounts(fixed)).toEqual({ amountNet: 10, currency: 'EUR' });
    expect(computeBenefitWindow(fixed, new Date('2026-01-01T00:00:00Z')).remainingAmountNet).toBe(10);
  });

  it('uses the amount in the given currency', () => {
    expect(buildAdvantageSummary(fixed, 'USD', 11.5)).toBe('11.50 USD credit');
    expect(buildAdvantageAmounts(fixed, 'USD', 11.5)).toEqual({ amountNet: 11.5, currency: 'USD' });
    expect(computeBenefitWindow(fixed, new Date('2026-01-01T00:00:00Z'), 11.5).remainingAmountNet).toBe(11.5);
  });

  it('labels a redemption in its own currency (EUR for rows without one)', () => {
    const redemption = {
      codeSnapshot: 'SAVE10',
      benefitStartsAt: new Date('2026-01-01T00:00:00Z'),
      remainingAmountNet: '5.0000',
      currency: 'GBP',
      promotion: fixed,
    } as never;

    expect(buildActivePromotionDisplay(redemption, undefined, 8.5).advantageLabel).toBe('8.50 GBP credit');
    expect(
      buildActivePromotionDisplay({ ...(redemption as object), currency: undefined } as never).advantageLabel,
    ).toBe('10.00 EUR credit');
  });
});

describe('product scopes', () => {
  it('honours the plan scope', () => {
    expect(isPlanEligible({ planScope: PromotionProductScope.ALL, applicablePlanIds: ['p2'] } as never, 'p1')).toBe(
      true,
    );
    expect(isPlanEligible({ planScope: PromotionProductScope.NONE, applicablePlanIds: null } as never, 'p1')).toBe(
      false,
    );
    expect(
      isPlanEligible({ planScope: PromotionProductScope.SELECTED, applicablePlanIds: ['p1'] } as never, 'p1'),
    ).toBe(true);
    expect(isPlanEligible({ planScope: PromotionProductScope.SELECTED, applicablePlanIds: [] } as never, 'p1')).toBe(
      false,
    );
  });

  it('infers the plan scope of rows without one', () => {
    expect(resolvePlanScope({ applicablePlanIds: null } as never)).toBe(PromotionProductScope.ALL);
    expect(resolvePlanScope({ applicablePlanIds: ['p1'] } as never)).toBe(PromotionProductScope.SELECTED);
    expect(resolvePlanScope({ planScope: PromotionProductScope.NONE } as never)).toBe(PromotionProductScope.NONE);
  });

  it('applies to articles only with an article scope and an article advantage type', () => {
    const base = { advantageType: PromotionAdvantageType.PERCENTAGE, applicableArticleIds: ['a1'] };

    expect(isArticleEligible({ ...base, articleScope: PromotionProductScope.ALL } as never, 'a2')).toBe(true);
    expect(isArticleEligible({ ...base, articleScope: PromotionProductScope.SELECTED } as never, 'a1')).toBe(true);
    expect(isArticleEligible({ ...base, articleScope: PromotionProductScope.SELECTED } as never, 'a2')).toBe(false);
    expect(isArticleEligible({ ...base, articleScope: PromotionProductScope.NONE } as never, 'a1')).toBe(false);
    expect(isArticleEligible({ ...base } as never, 'a1')).toBe(false);
    expect(
      isArticleEligible(
        { ...base, advantageType: PromotionAdvantageType.FREE_DAYS, articleScope: PromotionProductScope.ALL } as never,
        'a1',
      ),
    ).toBe(false);
  });
});

describe('percentage advantage', () => {
  const percentage = (config: Record<string, unknown>) =>
    ({ advantageType: PromotionAdvantageType.PERCENTAGE, advantageConfig: config }) as never;

  it('summarizes and structures percent and periods', () => {
    expect(buildAdvantageSummary(percentage({ percent: 15 }))).toBe('15% off');
    expect(buildAdvantageSummary(percentage({ percent: 12.5, billingPeriods: 3 }))).toBe(
      '12.5% off for 3 billing periods',
    );
    expect(buildAdvantageSummary(percentage({ percent: 10, billingPeriods: 1 }))).toBe('10% off for 1 billing period');
    expect(buildAdvantageAmounts(percentage({ percent: 15 }))).toEqual({ percent: 15 });
    expect(buildAdvantageAmounts(percentage({ percent: 15, billingPeriods: 2 }))).toEqual({ percent: 15, periods: 2 });
  });

  it('counts billing periods only when limited', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');

    expect(computeBenefitWindow(percentage({ percent: 15 }), now)).toEqual({ benefitStartsAt: now });
    expect(computeBenefitWindow(percentage({ percent: 15, billingPeriods: 3 }), now)).toEqual({
      benefitStartsAt: now,
      remainingBillingPeriods: 3,
    });
  });

  it('validates and coerces the config from form strings', () => {
    const config = { percent: '20', billingPeriods: '', maxDiscountNet: '50' } as never;

    validateAdvantageConfig(PromotionAdvantageType.PERCENTAGE, config);

    expect(config).toEqual({ percent: 20, billingPeriods: null, maxDiscountNet: 50 });

    const limited = { percent: 5, billingPeriods: '6' } as never;

    validateAdvantageConfig(PromotionAdvantageType.PERCENTAGE, limited);

    expect(limited).toEqual({ percent: 5, billingPeriods: 6, maxDiscountNet: null });
  });

  it('rejects invalid percentage configs', () => {
    for (const config of [
      { percent: 0 },
      { percent: 101 },
      { percent: 'x' },
      { percent: 10, billingPeriods: 1.5 },
      { percent: 10, billingPeriods: 0 },
      { percent: 10, maxDiscountNet: -1 },
    ]) {
      expect(() => validateAdvantageConfig(PromotionAdvantageType.PERCENTAGE, config as never)).toThrow();
    }
  });
});

describe('estimateArticleDiscounts', () => {
  const lines = [
    { key: 'a', net: 30 },
    { key: 'b', net: 70 },
  ];

  it('splits one fixed amount proportionally across the lines', () => {
    const result = estimateArticleDiscounts(
      { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 10 } } as never,
      lines,
    );

    expect(result.get('a')).toBe(3);
    expect(result.get('b')).toBe(7);
  });

  it('caps a fixed amount at the lines and uses the currency amount', () => {
    const result = estimateArticleDiscounts(
      { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 10 } } as never,
      lines,
      { fixedAmountNet: 500 },
    );

    expect(result.get('a')).toBe(30);
    expect(result.get('b')).toBe(70);
  });

  it('rounds to cents and keeps the total', () => {
    const result = estimateArticleDiscounts(
      { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 10 } } as never,
      [
        { key: 'a', net: 1 },
        { key: 'b', net: 1 },
        { key: 'c', net: 1 },
      ],
    );
    const values = [...result.values()];

    expect(Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100).toBe(3);

    const third = estimateArticleDiscounts(
      { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 1 } } as never,
      [
        { key: 'a', net: 10 },
        { key: 'b', net: 10 },
        { key: 'c', net: 10 },
      ],
    );

    expect([...third.values()].sort()).toEqual([0.33, 0.33, 0.34]);
  });

  it('takes the percent of each line and caps the total proportionally', () => {
    const promotion = {
      advantageType: PromotionAdvantageType.PERCENTAGE,
      advantageConfig: { percent: 10 },
    } as never;

    expect([...estimateArticleDiscounts(promotion, lines).entries()]).toEqual([
      ['a', 3],
      ['b', 7],
    ]);
    expect([...estimateArticleDiscounts(promotion, lines, { maxDiscountNet: 5 }).entries()]).toEqual([
      ['a', 1.5],
      ['b', 3.5],
    ]);
  });

  it('gives nothing for plan-only types and zero lines', () => {
    const result = estimateArticleDiscounts(
      { advantageType: PromotionAdvantageType.FREE_DAYS, advantageConfig: { days: 3 } } as never,
      lines,
    );

    expect([...result.values()]).toEqual([0, 0]);
    expect(
      estimateArticleDiscounts(
        { advantageType: PromotionAdvantageType.PERCENTAGE, advantageConfig: { percent: 10 } } as never,
        [{ key: 'z', net: 0 }],
      ).get('z'),
    ).toBe(0);
  });
});

describe('estimatePlanFirstPeriodDiscount', () => {
  it('estimates each advantage type on the first period', () => {
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 50 } } as never,
        { periodNet: 20 },
      ),
    ).toBe(20);
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.FIXED_AMOUNT_NET, advantageConfig: { amountNet: 50 } } as never,
        { periodNet: 100, fixedAmountNet: 40 },
      ),
    ).toBe(40);
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.PERCENTAGE, advantageConfig: { percent: 25 } } as never,
        { periodNet: 80, maxDiscountNet: 15 },
      ),
    ).toBe(15);
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.FREE_BILLING_PERIODS, advantageConfig: { periods: 1 } } as never,
        { periodNet: 80 },
      ),
    ).toBe(80);
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.FREE_DAYS, advantageConfig: { days: 15 } } as never,
        { periodNet: 60 },
      ),
    ).toBe(30);
    expect(
      estimatePlanFirstPeriodDiscount(
        { advantageType: PromotionAdvantageType.FREE_DAYS, advantageConfig: { days: 90 } } as never,
        { periodNet: 60, periodDays: 30 },
      ),
    ).toBe(60);
  });
});

describe('estimateArticleDiscounts in other currencies', () => {
  const promotion = { advantageType: PromotionAdvantageType.PERCENTAGE, advantageConfig: { percent: 25 } } as never;
  const lines = [
    { key: 'a', net: 333 },
    { key: 'b', net: 1001 },
  ];
  const total = (currency?: string) =>
    [...estimateArticleDiscounts(promotion, lines, { currency }).values()].reduce((sum, value) => sum + value, 0);

  it('gives whole yen, and cents where the currency has them', () => {
    expect([...estimateArticleDiscounts(promotion, lines, { currency: 'JPY' }).values()].every(Number.isInteger)).toBe(
      true,
    );
    expect(total('JPY')).toBe(334);
    expect(total('USD')).toBeCloseTo(333.5, 5);
    expect(total()).toBeCloseTo(333.5, 5);
  });
});
