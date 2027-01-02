import type { DomainTldOffer } from '../types/domain-services.types';

import { numberOrNull, priceOf, toNumeric } from './domain-prices.utils';

describe('prices of domains', () => {
  const offer = { register: 30, renew: 5, transfer: null } as DomainTldOffer;

  it('always set the first year', () => {
    expect(priceOf(offer, 'register')).toEqual({ regular: 5, first: 30 });
    expect(priceOf(offer, 'transfer')).toEqual({ regular: 5, first: 5 });
    expect(priceOf(offer, 'connect')).toEqual({ regular: 5, first: 5 });
  });

  it('are unknown without a renewal price', () => {
    expect(priceOf({ ...offer, renew: null }, 'register')).toBeNull();
  });

  it('are stored as text and never negative', () => {
    expect([1.5, 0, -1, Number.NaN, null].map(toNumeric)).toEqual(['1.5', '0', null, null, null]);
    expect(['1.50', 2, null, undefined].map(numberOrNull)).toEqual([1.5, 2, null, null]);
  });
});
