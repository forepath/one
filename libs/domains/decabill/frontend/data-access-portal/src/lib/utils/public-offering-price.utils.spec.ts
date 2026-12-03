import type { PublicServicePlanOffering } from '../types/portal-service-plans.types';

import { formatPublicOfferingAmount, formatPublicOfferingPrice } from './public-offering-price.utils';

describe('formatPublicOfferingPrice', () => {
  const baseOffering: PublicServicePlanOffering = {
    id: 'plan-1',
    name: 'Pro',
    description: null,
    serviceTypeId: 'st-1',
    serviceTypeName: 'Hosting',
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    billInAdvance: false,
    autoRecalculatePriceDaily: false,
    totalPrice: 10,
    totalGross: 11.9,
    taxRate: 19,
    orderingHighlights: [],
    allowCustomerLocationSelection: false,
    allowCustomerServerTypeSelection: false,
    allowCustomerProviderSelection: false,
    allowedProviders: [],
    withdrawalPolicy: {
      periodDays: 14,
      allowedAfterProvisioning: true,
      unprovisionedAlwaysWithdrawable: true,
      provisionedRefundPolicy: 'unused_period_prorated',
    },
  };

  it('returns totalGross without prefix for fixed-price plans', () => {
    expect(formatPublicOfferingPrice(baseOffering)).toEqual({
      prefix: '',
      amount: 11.9,
      currency: 'EUR',
      unavailable: false,
    });
  });

  it('returns from prefix when selectable plan has lower totalGrossFrom', () => {
    const offering: PublicServicePlanOffering = {
      ...baseOffering,
      allowCustomerServerTypeSelection: true,
      totalGrossFrom: 4.94,
    };

    expect(formatPublicOfferingPrice(offering)).toEqual({
      prefix: 'from ',
      amount: 4.94,
      currency: 'EUR',
      unavailable: false,
    });
  });

  it('returns totalGross when totalGrossFrom is not lower', () => {
    const offering: PublicServicePlanOffering = {
      ...baseOffering,
      allowCustomerServerTypeSelection: true,
      totalGrossFrom: 12,
    };

    expect(formatPublicOfferingPrice(offering)).toEqual({
      prefix: '',
      amount: 11.9,
      currency: 'EUR',
      unavailable: false,
    });
  });

  it('carries the offering currency', () => {
    expect(formatPublicOfferingPrice({ ...baseOffering, currency: 'USD', totalGross: 13.1 })).toEqual({
      prefix: '',
      amount: 13.1,
      currency: 'USD',
      unavailable: false,
    });
  });

  it('flags offerings without a price in the currency', () => {
    expect(
      formatPublicOfferingPrice({
        ...baseOffering,
        currency: 'USD',
        totalPrice: null,
        totalGross: null,
        priceUnavailable: true,
      }),
    ).toEqual({ prefix: '', amount: null, currency: 'USD', unavailable: true });
  });
});

describe('formatPublicOfferingAmount', () => {
  it('keeps the former EUR output', () => {
    expect(formatPublicOfferingAmount(1234.5, 'EUR', 'en-US')).toBe('€1,234.50');
    expect(formatPublicOfferingAmount(9.9, undefined, 'en-US')).toBe('€9.90');
  });

  it('writes sign symbols directly and letter symbols with a space', () => {
    expect(formatPublicOfferingAmount(12, 'USD', 'en-US')).toBe('$12.00');
    expect(formatPublicOfferingAmount(12, 'GBP', 'en-US')).toBe('£12.00');
    expect(formatPublicOfferingAmount(12, 'CHF', 'en-US')).toBe('CHF 12.00');
  });
});
