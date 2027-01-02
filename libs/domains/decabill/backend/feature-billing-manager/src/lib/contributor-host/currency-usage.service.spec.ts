import { CurrencyUsageService } from './currency-usage.service';

describe('CurrencyUsageService', () => {
  const query = jest.fn();
  const service = new CurrencyUsageService({ query } as never);

  beforeEach(() => query.mockReset());

  it('counts the documents of one tenant', async () => {
    query.mockResolvedValue([{ currency: 'USD', count: 3 }]);

    await expect(service.listTenantDocumentCurrencies('acme')).resolves.toEqual([{ currency: 'USD', count: 3 }]);

    const [sql, params] = query.mock.calls[0];

    expect(params).toEqual(['acme']);

    for (const table of ['billing_invoices', 'billing_supplier_invoices', 'billing_offers', 'billing_projects']) {
      expect(sql).toContain(table);
    }
  });

  it.each([true, false])('asks for anything in another currency than EUR (%s)', async (needed) => {
    query.mockResolvedValue([{ needed }]);

    await expect(service.needsForeignRates()).resolves.toBe(needed);

    const [sql, params] = query.mock.calls[0];

    expect(sql).toContain('billing_inventory_articles');
    expect(sql).toContain("billing_currency IS NOT NULL AND UPPER(billing_currency) <> 'EUR'");
    expect(sql).toContain("billing_subscriptions WHERE UPPER(currency) <> 'EUR'");
    expect(sql).toContain('EXISTS (SELECT 1 FROM billing_catalog_prices)');
    expect(sql).not.toContain('billing_service_types');
    expect(params).toBeUndefined();
  });

  it('checks active service types of providers whose catalog is not in EUR', async () => {
    const providers = [
      { id: 'hetzner', catalogCurrency: 'EUR' },
      { id: 'digital-ocean', catalogCurrency: 'usd' },
      { id: 'custom' },
    ];

    query.mockResolvedValue([{ needed: true }]);
    await new CurrencyUsageService({ query } as never, { list: () => providers } as never).needsForeignRates();

    const [sql, params] = query.mock.calls[0];

    expect(sql).toContain('billing_service_types');
    expect(sql).toContain('allowed_providers ?| $1::text[]');
    expect(params).toEqual([['digital-ocean']]);
  });
});
