import { BadRequestException } from '@nestjs/common';

import { MetersController } from './meters.controller';

describe('MetersController (currency prices)', () => {
  const row = {
    id: '11111111-1111-4111-8111-111111111111',
    key: 'traffic',
    name: 'Traffic',
    aggregator: 'sum',
    defaultUnitPriceNet: '0.0100',
    defaultIncludedUsage: '0',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };
  const metersRepository = { findAll: jest.fn(), findByIdOrThrow: jest.fn() };
  const meterService = {
    mapMeterToResponse: jest.fn((meter: typeof row) => ({ id: meter.id, defaultUnitPriceNet: 0.01 })),
    createMeter: jest.fn(),
    updateMeter: jest.fn(),
  };
  const views = {
    forTargets: jest.fn(),
    validateInput: jest.fn(),
    save: jest.fn(),
  };
  const controller = new MetersController(metersRepository as never, meterService as never, views as never);

  beforeEach(() => {
    jest.clearAllMocks();
    views.forTargets.mockResolvedValue(new Map());
    views.validateInput.mockImplementation((_type: unknown, prices: unknown) => prices ?? []);
    views.save.mockResolvedValue(undefined);
  });

  it('lists meters with prices of the default unit price (empty lists for EUR-only tenants)', async () => {
    metersRepository.findAll.mockResolvedValue([row]);

    await expect(controller.list()).resolves.toEqual([
      { id: row.id, defaultUnitPriceNet: 0.01, prices: [], currencyPrices: [] },
    ]);
    expect(views.forTargets).toHaveBeenCalledWith('meter', [{ targetId: row.id, eurAmount: 0.01 }]);
  });

  it('create validates prices before storing the meter and saves them afterwards', async () => {
    meterService.createMeter.mockResolvedValue(row);
    views.forTargets.mockResolvedValue(
      new Map([
        [
          row.id,
          {
            prices: [{ currency: 'USD', amount: 0.012 }],
            currencyPrices: [{ currency: 'USD', amount: 0.012, source: 'explicit' }],
          },
        ],
      ]),
    );

    const prices = [{ currency: 'USD', amount: 0.012 }];
    const result = await controller.create({
      key: 'traffic',
      name: 'Traffic',
      aggregator: 'sum',
      defaultUnitPriceNet: 0.01,
      prices,
    });

    expect(views.validateInput).toHaveBeenCalledWith('meter', prices);
    expect(views.save).toHaveBeenCalledWith('meter', row.id, prices);
    expect(result.prices).toEqual(prices);
  });

  it('update with invalid prices fails before the meter changes', async () => {
    views.validateInput.mockImplementation(() => {
      throw new BadRequestException('Unknown currency XXX');
    });

    await expect(controller.update(row.id, { prices: [{ currency: 'XXX', amount: 1 }] })).rejects.toThrow(
      BadRequestException,
    );
    expect(meterService.updateMeter).not.toHaveBeenCalled();
  });
});
