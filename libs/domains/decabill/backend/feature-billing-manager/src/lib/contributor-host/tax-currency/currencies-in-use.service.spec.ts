import { CurrenciesInUseService } from './currencies-in-use.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('CurrenciesInUseService', () => {
  const dataSource = { query: jest.fn() };
  const customerCurrency = { tenantDefaultCurrency: jest.fn() };
  const service = new CurrenciesInUseService(dataSource as never, customerCurrency as never);

  it('tenant default plus customer currencies of the tenant, never EUR or unknown codes', async () => {
    customerCurrency.tenantDefaultCurrency.mockReturnValue('CHF');
    dataSource.query.mockResolvedValue([{ currency: 'USD' }, { currency: 'eur' }, { currency: 'XXX' }]);

    await expect(service.listInUse()).resolves.toEqual(['CHF', 'USD']);
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('u.tenant_id = $1'), ['tenant-a']);
  });

  it('is empty when everybody pays in EUR', async () => {
    customerCurrency.tenantDefaultCurrency.mockReturnValue('EUR');
    dataSource.query.mockResolvedValue([]);

    await expect(service.listInUse()).resolves.toEqual([]);
  });
});
