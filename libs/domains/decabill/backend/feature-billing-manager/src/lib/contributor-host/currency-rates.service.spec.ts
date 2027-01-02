import { isoToday } from '@forepath/decabill/backend/util-booking-date';

import { CurrencyRatesService } from './currency-rates.service';

describe('CurrencyRatesService', () => {
  const rates = { findRate: jest.fn() };
  const service = new CurrencyRatesService(rates as never);

  it.each([
    [{ rate: 1.08 }, 1.08],
    [{ rate: 0 }, null],
    [null, null],
  ])('turns the rate %j into %s', async (found, expected) => {
    rates.findRate.mockResolvedValue(found);

    await expect(service.findRatePerEuro('USD')).resolves.toBe(expected);
    expect(rates.findRate).toHaveBeenCalledWith('USD', isoToday(), 'EUR');
  });
});
