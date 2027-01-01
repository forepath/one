import { DEFAULT_BILLING_COUNTRY_CODE, withOptionalCountry } from './billing-country-default';
import {
  formatProjectHourlyRate,
  formatProjectOpenBillableAmount,
  formatProjectPriceLimitBadge,
  formatProjectPricing,
  formatProjectUnbilledTravel,
  formatSubscriptionPriceCell,
  getBillingIntervalDurationLabel,
  getBillingIntervalTypeLabel,
  getPromotionAdvantageText,
  getPromotionFreeDaysLabel,
  getPromotionFreePeriodsLabel,
  getPromotionPercentLabel,
  getPromotionRedemptionTargetLabel,
} from './billing-status-labels';
import { nextBillingDate, NextBillingDayPipe } from './pipes/next-billing-day.pipe';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('./billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('next billing day', () => {
  it('computes the next billing day', () => {
    const now = new Date(2026, 9, 29);

    expect(nextBillingDate(28, now)).toEqual(new Date(2026, 10, 28));
    expect(nextBillingDate(30, now)).toBeNull();
    expect(new NextBillingDayPipe().transform(null)).toBe('');
  });
});

describe('interval and plural labels (DB-04 / DB-08 b / DB-27)', () => {
  it('maps interval types to labels', () => {
    expect(getBillingIntervalTypeLabel('month')).toBe('Months');
    expect(getBillingIntervalTypeLabel('hour')).toBe('Hours');
  });

  it('uses real plural forms', () => {
    expect(getBillingIntervalDurationLabel(1, 'month')).toBe('1 month');
    expect(getBillingIntervalDurationLabel(3, 'month')).toBe('3 months');
    expect(getBillingIntervalDurationLabel(14, 'day')).toBe('14 days');
    expect(getPromotionFreeDaysLabel(1)).toBe('1 day free');
    expect(getPromotionFreePeriodsLabel(2)).toBe('2 billing periods free');
  });

  it('prefers localized advantage text when the numbers are known', () => {
    expect(getPromotionAdvantageText({ advantageType: 'free_days', days: 14, advantageSummary: 'x' })).toBe(
      '14 days free',
    );
    expect(getPromotionAdvantageText({ advantageType: 'fixed_amount_net', advantageSummary: '10.00 EUR credit' })).toBe(
      '10.00 EUR credit',
    );
    expect(
      getPromotionAdvantageText({
        advantageType: 'fixed_amount_net',
        amountNet: 5,
        currency: 'EUR',
        advantageSummary: '5.00 EUR credit',
      }),
    ).toBe('€5.00 credit');
    expect(getPromotionAdvantageText({ advantageType: 'percentage', percent: 15, advantageSummary: 'x' })).toBe(
      '15% off',
    );
    expect(getPromotionAdvantageText({ advantageType: 'percentage', percent: 12.5, periods: 3 })).toBe(
      '12.5% off for 3 billing periods',
    );
    expect(getPromotionPercentLabel(10, 1)).toBe('10% off for 1 billing period');
  });

  it('labels article order redemptions with the order number', () => {
    expect(getPromotionRedemptionTargetLabel({ articleOrderId: 'o1', articleOrderNumber: 'ORD-2026-00001' })).toBe(
      'Order ORD-2026-00001',
    );
    expect(getPromotionRedemptionTargetLabel({ subscriptionNumber: 'SUB-1' })).toBe('SUB-1');
    expect(getPromotionRedemptionTargetLabel({ articleOrderId: 'o1' })).toBe('N/A');
  });

  it('formats project rates and amounts with the one money format (DB-03)', () => {
    expect(formatProjectHourlyRate(110, 'EUR')).toBe('€110.00 / h');
    expect(formatProjectOpenBillableAmount(1210, 'EUR')).toBe('€1,210.00');
    expect(formatProjectOpenBillableAmount(Number.NaN, 'EUR')).toBe('€0.00');
  });

  it('formats project pricing per model', () => {
    expect(formatProjectPricing({ pricingModel: 'hourly', hourlyRateNet: 110, currency: 'EUR' })).toBe('€110.00 / h');
    expect(formatProjectPricing({ hourlyRateNet: 110, currency: 'EUR' })).toBe('€110.00 / h');
    expect(
      formatProjectPricing({ pricingModel: 'capped', hourlyRateNet: 110, priceLimitNet: 5000, currency: 'EUR' }),
    ).toBe('€110.00 / h');
    expect(formatProjectPriceLimitBadge({ pricingModel: 'capped', priceLimitNet: 5000, currency: 'EUR' })).toBe(
      'Max €5,000.00',
    );
    expect(formatProjectPriceLimitBadge({ pricingModel: 'hourly', priceLimitNet: 5000, currency: 'EUR' })).toBeNull();
    expect(
      formatProjectPricing({ pricingModel: 'fixed', hourlyRateNet: 0, priceLimitNet: 5000, currency: 'EUR' }),
    ).toBe('Fixed €5,000.00');
  });

  it('formats unbilled travel as distance and driving time, - without travel prices', () => {
    expect(formatProjectUnbilledTravel({ unbilledTravelKm: 120.54, unbilledTravelMinutes: 75 })).toBe(
      '120.5 km / 1h 15m',
    );
    expect(formatProjectUnbilledTravel({ unbilledTravelKm: 0, unbilledTravelMinutes: 0 })).toBe('0 km / 0m');
    expect(formatProjectUnbilledTravel({ unbilledTravelKm: null, unbilledTravelMinutes: null })).toBe('-');
  });
});

describe('subscription price cell (DB-19)', () => {
  const fmt = (n: number) => `€${n.toFixed(2)}`;

  it('adds the interval', () => {
    expect(formatSubscriptionPriceCell(5.95, { value: 1, type: 'month' }, false, fmt)).toBe('€5.95 / Monthly');
  });

  it('reads "Usage-based" for postpaid rows', () => {
    expect(formatSubscriptionPriceCell(undefined, null, true, fmt)).toBe('Usage-based');
    expect(formatSubscriptionPriceCell(undefined, null, false, fmt)).toBe('-');
  });
});

describe('country default (DB-10)', () => {
  it('has no preselected country and omits an empty one', () => {
    expect(DEFAULT_BILLING_COUNTRY_CODE).toBe('');
    expect(withOptionalCountry({ city: 'Bonn', country: '' })).toEqual({ city: 'Bonn' });
    expect(withOptionalCountry({ country: 'DE' })).toEqual({ country: 'DE' });
  });
});
