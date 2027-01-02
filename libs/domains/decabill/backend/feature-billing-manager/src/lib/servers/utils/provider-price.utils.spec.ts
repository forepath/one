import {
  ProviderCatalogUnavailableException,
  ProviderPriceUnavailableException,
  type ProviderServerTypesService,
} from '../../services/provider-server-types.service';

import {
  ignoreProviderPriceUnavailable,
  resolveLowestServerTypePriceMonthly,
  resolveServerTypePriceMonthly,
} from './provider-price.utils';

describe('prices of providers', () => {
  describe('resolveServerTypePriceMonthly', () => {
    it('treats a price of zero as missing', async () => {
      const service = { getServerTypes: jest.fn().mockResolvedValue([{ id: 'cx11', priceMonthly: 0 }]) };

      await expect(resolveServerTypePriceMonthly(service as never, 'hetzner', 'cx11')).resolves.toBeNull();
      await expect(resolveLowestServerTypePriceMonthly(service as never, 'hetzner', ['cx11'])).resolves.toBeNull();
    });

    it('returns provider catalog price for matching server type', async () => {
      const providerServerTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          { id: 'cx11', priceMonthly: 4.15 },
          { id: 'cpx11', priceMonthly: 6.49 },
        ]),
      } as unknown as ProviderServerTypesService;

      await expect(resolveServerTypePriceMonthly(providerServerTypesService, 'hetzner', 'cpx11', {})).resolves.toBe(
        6.49,
      );
    });

    it('throws instead of using a foreign price when no exchange rate is available', async () => {
      const providerServerTypesService = {
        getServerTypes: jest
          .fn()
          .mockResolvedValue([
            { id: 's-1vcpu-1gb', priceUnavailable: true, providerCurrency: 'USD', providerPriceMonthly: 6 },
          ]),
      } as unknown as ProviderServerTypesService;

      await expect(
        resolveServerTypePriceMonthly(providerServerTypesService, 'digital-ocean', 's-1vcpu-1gb', {}),
      ).rejects.toBeInstanceOf(ProviderPriceUnavailableException);
    });
  });

  describe('resolveLowestServerTypePriceMonthly', () => {
    it('leaves out types whose price is unavailable', async () => {
      const providerServerTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          { id: 'a', priceUnavailable: true, providerPriceMonthly: 1 },
          { id: 'b', priceMonthly: 7 },
        ]),
      } as unknown as ProviderServerTypesService;

      await expect(resolveLowestServerTypePriceMonthly(providerServerTypesService, 'p', ['a', 'b'], {})).resolves.toBe(
        7,
      );
    });
  });

  describe('ignoreProviderPriceUnavailable', () => {
    it('swallows only the unavailable-price error', () => {
      expect(ignoreProviderPriceUnavailable(new ProviderPriceUnavailableException('x', 'USD'))).toBeUndefined();
      expect(() => ignoreProviderPriceUnavailable(new Error('boom'))).toThrow('boom');
      expect(
        ignoreProviderPriceUnavailable(new ProviderCatalogUnavailableException('hetzner', 'HETZNER_API_TOKEN not set')),
      ).toBeUndefined();
    });
  });
});
