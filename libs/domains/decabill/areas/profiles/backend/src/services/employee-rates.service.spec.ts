import { BadRequestException } from '@nestjs/common';

import { EmployeeRatesService } from './employee-rates.service';

describe('EmployeeRatesService', () => {
  const rates = {
    functionalCurrency: jest.fn(),
    validateRate: jest.fn(),
    listRates: jest.fn(),
    replaceRates: jest.fn(),
    deleteRate: jest.fn(),
    deleteAllRates: jest.fn(),
    valuePendingHours: jest.fn(),
    revalueHours: jest.fn(),
  };
  const service = new EmployeeRatesService(rates);
  const existing = {
    id: 'e1',
    tenantId: 't1',
    userId: 'u1',
    hourlyCostRateNet: '55.00',
    hourlyCostRateCurrency: 'EUR',
  };
  const chf = { currency: 'CHF', amount: 52 };

  beforeEach(() => {
    jest.resetAllMocks();
    rates.functionalCurrency.mockReturnValue('EUR');
    rates.validateRate.mockImplementation((price) => price);
    rates.listRates.mockResolvedValue([chf]);
  });

  it('leaves the rate alone when the request does not name it', async () => {
    const change = service.toChange({ city: 'Bonn' }, existing as never);

    expect(change).toEqual({ touched: false, columns: {}, currency: 'EUR' });
    await expect(service.isDifferent(change, existing as never)).resolves.toBe(false);
    await service.save('e1', change);
    expect(rates.replaceRates).not.toHaveBeenCalled();
    expect(rates.deleteRate).not.toHaveBeenCalled();
  });

  it('removes the rates in other currencies together with the rate', () => {
    expect(service.toChange({ hourlyCostRateNet: null }, existing as never)).toEqual({
      touched: true,
      columns: { hourlyCostRateNet: null, hourlyCostRateCurrency: null },
      prices: [],
      currency: 'EUR',
    });
  });

  it('refuses a currency that is listed twice', () => {
    expect(() => service.toChange({ hourlyCostRateNet: 50, hourlyCostRatePrices: [chf, chf] }, null)).toThrow(
      new BadRequestException('Currency CHF is listed more than once'),
    );
  });

  it('notices a new amount, currency or other rate', async () => {
    const isDifferent = async (dto: object): Promise<boolean> =>
      await service.isDifferent(service.toChange(dto, existing as never), existing as never);

    await expect(isDifferent({ hourlyCostRateNet: 55, hourlyCostRatePrices: [chf] })).resolves.toBe(false);
    await expect(isDifferent({ hourlyCostRateNet: 60 })).resolves.toBe(true);
    await expect(isDifferent({ hourlyCostRateCurrency: 'USD' })).resolves.toBe(true);
    await expect(isDifferent({ hourlyCostRateNet: 55, hourlyCostRatePrices: [] })).resolves.toBe(true);
  });

  it('replaces the other rates, or only drops the one in the own currency', async () => {
    rates.deleteRate.mockRejectedValue(new Error('not there'));

    await service.save('e1', service.toChange({ hourlyCostRateNet: 55, hourlyCostRatePrices: [chf] }, null));
    await service.save('e1', service.toChange({ hourlyCostRateNet: 55, hourlyCostRateCurrency: 'CHF' }, null));

    expect(rates.replaceRates).toHaveBeenCalledWith('e1', [chf], 'EUR');
    expect(rates.deleteRate).toHaveBeenCalledWith('e1', 'CHF');
  });

  it('values hours, where a failure does not undo what was saved', async () => {
    rates.valuePendingHours.mockRejectedValue(new Error('no rate'));
    rates.revalueHours.mockResolvedValue({ cleared: 4, valued: 3 });

    await expect(service.valuePending('t1')).resolves.toBeUndefined();
    await expect(service.revalue(existing as never, { from: '2026-11-01' })).resolves.toEqual({
      cleared: 4,
      valued: 3,
    });
    expect(rates.revalueHours).toHaveBeenCalledWith('t1', 'u1', { from: '2026-11-01' });
    await service.deleteAll('e1');
    expect(rates.deleteAllRates).toHaveBeenCalledWith('e1');
    await expect(service.list('e1')).resolves.toEqual([chf]);
  });
});
