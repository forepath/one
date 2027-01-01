import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';

import { formatCustomerMeterPrice, formatCustomerPrice, priceUnavailableLabel } from './customer-price.util';

describe('customer-price.util', () => {
  it('formats EUR exactly like before when no currency is given', () => {
    expect(formatCustomerPrice(12.5, undefined)).toBe(formatBillingMoney(12.5));
    expect(formatCustomerPrice(12.5, null)).toBe(formatBillingMoney(12.5));
  });

  it('formats in the response currency', () => {
    expect(formatCustomerPrice(12.5, 'USD')).toBe(formatBillingMoney(12.5, 'USD'));
    expect(formatCustomerPrice(12.5, 'USD')).not.toBe(formatBillingMoney(12.5));
  });

  it('shows the unavailable label for flagged prices', () => {
    expect(formatCustomerPrice(null, 'USD', { unavailable: true })).toBe(priceUnavailableLabel());
  });

  it('formats meter unit prices with unit and currency', () => {
    expect(formatCustomerMeterPrice({ effectiveUnitPriceNet: 0.01, unitLabel: 'GB', currency: 'USD' })).toBe(
      `${formatBillingMoney(0.01, 'USD', { unitPrice: true })} / GB`,
    );
    expect(formatCustomerMeterPrice({ effectiveUnitPriceNet: null, currency: 'USD', priceUnavailable: true })).toBe(
      priceUnavailableLabel(),
    );
  });
});
