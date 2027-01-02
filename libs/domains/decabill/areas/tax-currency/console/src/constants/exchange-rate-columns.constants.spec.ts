import { createTestRate } from '../testing/exchange-rates.testing';

import { EXCHANGE_RATE_COLUMNS } from './exchange-rate-columns.constants';

describe('EXCHANGE_RATE_COLUMNS', () => {
  it('shows a rate', () => {
    const rate = createTestRate({ source: 'manual' });
    const values = Object.fromEntries(EXCHANGE_RATE_COLUMNS.map(({ id, value }) => [id, value?.(rate)]));

    expect(values).toEqual({
      date: expect.stringContaining('2026'),
      currency: 'USD',
      rate: expect.stringMatching(/^1[.,]0512$/),
      source: 'Manual',
    });
  });
});
