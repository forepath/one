import { BadRequestException } from '@nestjs/common';

import { OfferLineType } from '../constants/offer-line-type.constants';

import { assertOfferCurrencySupported, offerCurrencyViolation } from './offer-currency.util';

describe('offer currency util', () => {
  it('allows everything for EUR and missing currencies', () => {
    expect(offerCurrencyViolation('EUR', true, [OfferLineType.PLAN_TEMPLATE])).toBeNull();
    expect(offerCurrencyViolation(null, true, [OfferLineType.PLAN_TEMPLATE])).toBeNull();
    expect(offerCurrencyViolation(' eur ', true, [OfferLineType.PLAN_TEMPLATE])).toBeNull();
  });

  it('allows non-EUR offers with standard, article and project lines billed by invoice', () => {
    expect(
      offerCurrencyViolation('USD', false, [
        OfferLineType.STANDARD,
        OfferLineType.ARTICLE,
        OfferLineType.PROJECT_TEMPLATE,
      ]),
    ).toBeNull();
  });

  it('rejects plan template lines and open-position billing for non-EUR offers', () => {
    expect(offerCurrencyViolation('usd', false, [OfferLineType.PLAN_TEMPLATE])).toMatch(/Plan template lines.*USD/);
    expect(offerCurrencyViolation('CHF', true, [OfferLineType.STANDARD])).toMatch(/open positions.*CHF/);
    expect(() => assertOfferCurrencySupported('CHF', true, [])).toThrow(BadRequestException);
  });

  it('allows plan template lines and open positions when the offer is in the customer billing currency', () => {
    expect(offerCurrencyViolation('usd', true, [OfferLineType.PLAN_TEMPLATE], 'USD')).toBeNull();
    expect(() => assertOfferCurrencySupported('CHF', true, [OfferLineType.PLAN_TEMPLATE], 'chf')).not.toThrow();
  });

  it('rejects them when the offer currency differs from the customer billing currency (EUR offer included)', () => {
    expect(offerCurrencyViolation('EUR', false, [OfferLineType.PLAN_TEMPLATE], 'USD')).toMatch(
      /customer's billing currency \(USD\); this offer is in EUR/,
    );
    expect(offerCurrencyViolation('CHF', true, [], 'USD')).toMatch(/open positions.*\(USD\).*CHF/);
    expect(offerCurrencyViolation('EUR', false, [OfferLineType.STANDARD], 'USD')).toBeNull();
  });
});
