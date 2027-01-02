import { IS_PUBLIC_KEY } from '@forepath/shared/backend/util-access';

import { PublicExchangeRatesController } from './public-exchange-rates.controller';

describe('PublicExchangeRatesController', () => {
  const overviews = { getPublicRates: jest.fn() };
  const controller = new PublicExchangeRatesController(overviews as never);

  it('is public (no authentication)', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicExchangeRatesController)).toBe(true);
  });

  it('returns the public rates, which browsers keep for 15 minutes', async () => {
    const rates = { base: 'EUR', defaultCurrency: 'EUR', rates: [] };

    overviews.getPublicRates.mockResolvedValue(rates);

    await expect(controller.current()).resolves.toBe(rates);
    expect(Reflect.getMetadata('__headers__', controller.current)).toEqual([
      { name: 'Cache-Control', value: 'public, max-age=900' },
    ]);
  });
});
