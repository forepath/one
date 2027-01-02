import { CatalogPricesService } from '../../services/catalog-prices.service';

import { EmployeeHourlyRatesService } from './employee-hourly-rates.service';

describe('EmployeeHourlyRatesService', () => {
  const chf = { currency: 'CHF', amount: 52 };
  const prices = {
    validatePrice: jest.fn(),
    listForTargets: jest.fn(),
    replaceAll: jest.fn(),
    delete: jest.fn(),
    deleteForTarget: jest.fn(),
  };
  const valuation = { valuePending: jest.fn(), revalue: jest.fn() };
  const service = new EmployeeHourlyRatesService({
    get: (type: unknown) => (type === CatalogPricesService ? prices : valuation),
  } as never);

  it('stores rates as prices of the catalog', async () => {
    prices.validatePrice.mockReturnValue(chf);
    prices.listForTargets.mockResolvedValueOnce(new Map([['e1', [chf]]])).mockResolvedValueOnce(new Map());

    expect(service.validateRate(chf, 'EUR')).toEqual(chf);
    await expect(service.listRates('e1')).resolves.toEqual([chf]);
    await expect(service.listRates('e1')).resolves.toEqual([]);
    await service.replaceRates('e1', [chf], 'EUR');
    await service.deleteRate('e1', 'CHF');
    await service.deleteAllRates('e1');

    expect(prices.validatePrice).toHaveBeenCalledWith('employee_hourly_rate', 'CHF', 52, 'EUR');
    expect(prices.replaceAll).toHaveBeenCalledWith('employee_hourly_rate', 'e1', [chf], undefined, 'EUR');
    expect(prices.delete).toHaveBeenCalledWith('employee_hourly_rate', 'e1', 'CHF');
    expect(prices.deleteForTarget).toHaveBeenCalledWith('employee_hourly_rate', 'e1');
  });

  it('values recorded hours and trips', async () => {
    valuation.revalue
      .mockResolvedValueOnce({ cleared: 5, result: { timeEntries: 3, trips: 1 } })
      .mockResolvedValueOnce({ cleared: 0, result: null });
    await service.valuePendingHours('acme');

    await expect(service.revalueHours('acme', 'u1', { from: '2026-01-01' })).resolves.toEqual({
      cleared: 5,
      valued: 4,
    });
    await expect(service.revalueHours('acme', 'u1', {})).resolves.toEqual({ cleared: 0, valued: 0 });
    expect(valuation.valuePending).toHaveBeenCalledWith({ tenantId: 'acme' });
    expect(valuation.revalue).toHaveBeenCalledWith('acme', 'u1', { from: '2026-01-01' });
  });
});
