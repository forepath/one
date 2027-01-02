import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { ForbiddenException } from '@nestjs/common';

import { ExchangeRateOverviewService } from './exchange-rate-overview.service';

describe('ExchangeRateOverviewService', () => {
  const before = process.env.TENANTS;
  const rates = { findLatestEcbDate: jest.fn(), listCurrent: jest.fn() };
  const fx = { functionalCurrency: jest.fn(), findRate: jest.fn() };
  const usage = { listTenantDocumentCurrencies: jest.fn() };
  const tenantViews = { isGlobalViewsAllowed: jest.fn() };
  const settings = { defaultCurrency: 'EUR' };
  const service = new ExchangeRateOverviewService(
    rates as never,
    fx as never,
    usage as never,
    tenantViews as never,
    settings as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.TENANTS = 'default,acme';
    fx.functionalCurrency.mockReturnValue('EUR');
    tenantViews.isGlobalViewsAllowed.mockReturnValue(false);
  });

  afterAll(() => {
    if (before === undefined) delete process.env.TENANTS;
    else process.env.TENANTS = before;
  });

  describe('canEdit', () => {
    it('allows tenants on TENANTS_ALLOW_GLOBAL_VIEWS', () => {
      tenantViews.isGlobalViewsAllowed.mockImplementation((t: string) => t === 'default');

      expect(runWithTenantId('default', () => service.canEdit())).toBe(true);
      expect(runWithTenantId('acme', () => service.canEdit())).toBe(false);
    });

    it('allows any tenant of a single-tenant installation', () => {
      process.env.TENANTS = 'default';

      expect(runWithTenantId('default', () => service.canEdit())).toBe(true);
    });

    it('throws 403 from assertCanEdit when writes are not allowed', () => {
      expect(() => runWithTenantId('acme', () => service.assertCanEdit())).toThrow(ForbiddenException);
    });
  });

  describe('overview', () => {
    it('lists the non-EUR document currencies of the tenant with their current rate', async () => {
      usage.listTenantDocumentCurrencies.mockResolvedValue([
        { currency: 'USD', count: '3' },
        { currency: 'EUR', count: '10' },
        { currency: 'chf', count: 1 },
      ]);
      rates.findLatestEcbDate.mockResolvedValue('2026-12-02');
      fx.findRate.mockImplementation(async (currency: string) =>
        currency === 'USD' ? { rate: 1.05, rateDate: '2026-12-02', source: 'ecb' } : null,
      );

      const result = await runWithTenantId('acme', () => service.overview('2026-12-03'));

      expect(usage.listTenantDocumentCurrencies).toHaveBeenCalledWith('acme');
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
      process.env.TENANTS = 'default';
      usage.listTenantDocumentCurrencies.mockResolvedValue([]);
      rates.findLatestEcbDate.mockResolvedValue(null);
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

  describe('getPublicRates', () => {
    it('returns EUR first and only known currencies with a positive rate', async () => {
      rates.listCurrent.mockResolvedValue([
        { currency: 'CHF', rate: 0.9187, rateDate: '2026-12-03' },
        { currency: 'EUR', rate: 1, rateDate: '2026-12-03' },
        { currency: 'USD', rate: 1.0827, rateDate: '2026-12-03' },
        { currency: 'XAU', rate: 0.0004, rateDate: '2026-12-03' },
        { currency: 'JPY', rate: 0, rateDate: '2026-12-03' },
      ]);

      const result = await service.getPublicRates();

      expect(rates.listCurrent).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
      expect(result.base).toBe('EUR');
      expect(result.defaultCurrency).toBe('EUR');
      expect(result.rates.map(({ currency }) => currency)).toEqual(['EUR', 'CHF', 'USD']);
      expect(result.rates[0].rate).toBe(1);
    });

    it.each([
      ['usd', 'USD'],
      ['EURO', 'EUR'],
    ])('reports the default currency "%s" as %s', async (currency, expected) => {
      settings.defaultCurrency = currency;
      rates.listCurrent.mockResolvedValue([]);

      await expect(service.getPublicRates()).resolves.toMatchObject({ defaultCurrency: expected });
    });
  });
});
