import { runWithTenantId } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

import { ExchangeRatesService } from './exchange-rates.service';

describe('ExchangeRatesService', () => {
  const query = jest.fn();
  const fx = { functionalCurrency: jest.fn(), findRate: jest.fn() };
  const globalViews = { isGlobalViewsAllowedForTenant: jest.fn() };
  const tenants = { getConfiguredTenants: jest.fn() };
  const service = new ExchangeRatesService({ query } as never, fx as never, globalViews as never, tenants as never);

  beforeEach(() => {
    jest.resetAllMocks();
    fx.functionalCurrency.mockReturnValue('EUR');
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(false);
    tenants.getConfiguredTenants.mockReturnValue(['default', 'acme']);
  });

  describe('canEdit', () => {
    it('allows tenants on TENANTS_ALLOW_GLOBAL_VIEWS', () => {
      globalViews.isGlobalViewsAllowedForTenant.mockImplementation((t: string) => t === 'default');

      expect(runWithTenantId('default', () => service.canEdit())).toBe(true);
      expect(runWithTenantId('acme', () => service.canEdit())).toBe(false);
    });

    it('allows any tenant of a single-tenant installation', () => {
      tenants.getConfiguredTenants.mockReturnValue(['acme']);

      expect(runWithTenantId('acme', () => service.canEdit())).toBe(true);
    });

    it('throws 403 from assertCanEdit when writes are not allowed', () => {
      expect(() => runWithTenantId('acme', () => service.assertCanEdit())).toThrow(ForbiddenException);
    });
  });

  describe('overview', () => {
    it('lists the non-EUR document currencies of the tenant with their current rate', async () => {
      query
        .mockResolvedValueOnce([
          { currency: 'USD', count: '3' },
          { currency: 'EUR', count: '10' },
          { currency: 'chf', count: 1 },
        ])
        .mockResolvedValueOnce([{ latest: '2026-12-02' }]);
      fx.findRate.mockImplementation(async (currency: string) =>
        currency === 'USD' ? { rate: 1.05, rateDate: '2026-12-02', source: 'ecb' } : null,
      );

      const result = await runWithTenantId('acme', () => service.overview('2026-12-03'));

      expect(query.mock.calls[0][1]).toEqual(['acme']);
      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-12-03', 'EUR');
      expect(result).toEqual({
        functionalCurrency: 'EUR',
        currencies: [
          {
            currency: 'CHF',
            documentCount: 1,
            rate: null,
            rateDate: null,
            source: null,
            hasCurrentRate: false,
          },
          {
            currency: 'USD',
            documentCount: 3,
            rate: 1.05,
            rateDate: '2026-12-02',
            source: 'ecb',
            hasCurrentRate: true,
          },
        ],
        missingCurrencies: ['CHF'],
        latestEcbRateDate: '2026-12-02',
        canEdit: false,
      });
    });

    it('adds a non-EUR functional currency and reports a missing ECB date', async () => {
      fx.functionalCurrency.mockReturnValue('GBP');
      tenants.getConfiguredTenants.mockReturnValue(['default']);
      query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ latest: null }]);
      fx.findRate.mockResolvedValue({ rate: 0.85, rateDate: '2026-12-01', source: 'manual' });

      const result = await runWithTenantId('default', () => service.overview('2026-12-03'));

      expect(result.currencies).toEqual([
        {
          currency: 'GBP',
          documentCount: 0,
          rate: 0.85,
          rateDate: '2026-12-01',
          source: 'manual',
          hasCurrentRate: true,
        },
      ]);
      expect(result.missingCurrencies).toEqual([]);
      expect(result.latestEcbRateDate).toBeNull();
      expect(result.canEdit).toBe(true);
    });
  });
});
