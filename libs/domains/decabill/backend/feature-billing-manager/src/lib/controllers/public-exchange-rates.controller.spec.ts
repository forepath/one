import { IS_PUBLIC_KEY } from '@forepath/identity/backend';

import { PublicExchangeRatesController } from './public-exchange-rates.controller';

describe('PublicExchangeRatesController', () => {
  const fx = { currentRates: jest.fn() };
  const controller = new PublicExchangeRatesController(fx as never);

  afterEach(() => {
    delete process.env['BILLING_DEFAULT_CURRENCY'];
    jest.clearAllMocks();
  });

  it('is public (no authentication)', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicExchangeRatesController)).toBe(true);
  });

  it('returns EUR first and only known currencies with a positive rate', async () => {
    fx.currentRates.mockResolvedValue([
      { currency: 'CHF', rate: 0.9187, rateDate: '2026-12-03' },
      { currency: 'EUR', rate: 1, rateDate: '2026-12-03' },
      { currency: 'USD', rate: 1.0827, rateDate: '2026-12-03' },
      { currency: 'XAU', rate: 0.0004, rateDate: '2026-12-03' },
      { currency: 'JPY', rate: 0, rateDate: '2026-12-03' },
    ]);

    const result = await controller.current();

    expect(fx.currentRates).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(result.base).toBe('EUR');
    expect(result.defaultCurrency).toBe('EUR');
    expect(result.rates.map((r) => r.currency)).toEqual(['EUR', 'CHF', 'USD']);
    expect(result.rates[0].rate).toBe(1);
  });

  it('reports the tenant default currency (EUR for unknown values)', async () => {
    fx.currentRates.mockResolvedValue([]);

    process.env['BILLING_DEFAULT_CURRENCY'] = 'usd';
    expect((await controller.current()).defaultCurrency).toBe('USD');

    process.env['BILLING_DEFAULT_CURRENCY'] = 'EURO';
    expect((await controller.current()).defaultCurrency).toBe('EUR');
  });
});
