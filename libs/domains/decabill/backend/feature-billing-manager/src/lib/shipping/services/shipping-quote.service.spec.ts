import { BadRequestException } from '@nestjs/common';

import type { ShippingRateEntity } from '../entities/shipping-rate.entity';
import type { ShippingZoneEntity } from '../entities/shipping-zone.entity';

import { pickRate, ShippingQuoteService } from './shipping-quote.service';

const zone = (partial: Partial<ShippingZoneEntity>): ShippingZoneEntity =>
  ({
    id: 'z1',
    name: 'Domestic',
    countries: ['DE'],
    currency: 'EUR',
    freeFromNet: null,
    isActive: true,
    ...partial,
  }) as ShippingZoneEntity;
const rate = (id: string, maxWeightKg: string | null, priceNet: string): ShippingRateEntity =>
  ({ id, zoneId: 'z1', maxWeightKg, priceNet }) as ShippingRateEntity;

describe('ShippingQuoteService', () => {
  let zones: { findAll: jest.Mock; ratesOf: jest.Mock };
  let catalogPrices: { listForTargets: jest.Mock };
  let currencyPricing: { convert: jest.Mock };
  let service: ShippingQuoteService;

  beforeEach(() => {
    zones = {
      findAll: jest.fn(async () => [zone({}), zone({ id: 'z2', name: 'EU', countries: ['AT', 'FR'] })]),
      ratesOf: jest.fn(async () => [rate('r2', '31.5', '9.9'), rate('r1', '5', '4.9'), rate('r3', null, '29')]),
    };
    catalogPrices = { listForTargets: jest.fn(async () => new Map()) };
    currencyPricing = {
      convert: jest.fn(async (amount: number) => ({ amount: Math.round(amount * 0.95 * 100) / 100 })),
    };
    service = new ShippingQuoteService(zones as never, catalogPrices as never, currencyPricing as never);
  });

  it('charges nothing while no zone is configured (shipping costs off)', async () => {
    zones.findAll.mockResolvedValue([]);

    await expect(service.quote({ currency: 'EUR', country: 'US', weightKg: 3, goodsNet: 10 })).resolves.toMatchObject({
      status: 'not_configured',
      net: 0,
    });
  });

  it('picks the smallest weight bracket of the destination zone', async () => {
    await expect(service.quote({ currency: 'EUR', country: 'de', weightKg: 4, goodsNet: 10 })).resolves.toMatchObject({
      status: 'charged',
      net: 4.9,
      rateId: 'r1',
      zoneName: 'Domestic',
    });
    await expect(service.quote({ currency: 'EUR', country: 'DE', weightKg: 12, goodsNet: 10 })).resolves.toMatchObject({
      net: 9.9,
    });
    await expect(service.quote({ currency: 'EUR', country: 'DE', weightKg: 80, goodsNet: 10 })).resolves.toMatchObject({
      net: 29,
    });
  });

  it('is free from the zone threshold (converted to the order currency)', async () => {
    zones.findAll.mockResolvedValue([zone({ freeFromNet: '50' })]);

    await expect(service.quote({ currency: 'EUR', country: 'DE', weightKg: 1, goodsNet: 50 })).resolves.toMatchObject({
      status: 'free',
      net: 0,
    });
    await expect(service.quote({ currency: 'CHF', country: 'DE', weightKg: 1, goodsNet: 48 })).resolves.toMatchObject({
      status: 'free',
    });
    await expect(
      service.quote({ currency: 'EUR', country: 'DE', weightKg: 1, goodsNet: 49.99 }),
    ).resolves.toMatchObject({
      status: 'charged',
    });
  });

  it('uses a fixed threshold in the order currency before converting it', async () => {
    zones.findAll.mockResolvedValue([zone({ freeFromNet: '50' })]);
    // Fixed CHF threshold 60 (the ECB conversion would give 47.50).
    catalogPrices.listForTargets.mockImplementation(async (targetType: string) =>
      targetType === 'shipping_zone' ? new Map([['z1', [{ currency: 'CHF', amount: 60 }]]]) : new Map(),
    );

    await expect(service.quote({ currency: 'CHF', country: 'DE', weightKg: 1, goodsNet: 55 })).resolves.toMatchObject({
      status: 'charged',
    });
    await expect(service.quote({ currency: 'CHF', country: 'DE', weightKg: 1, goodsNet: 60 })).resolves.toMatchObject({
      status: 'free',
    });
  });

  it('uses an explicit currency price before converting', async () => {
    catalogPrices.listForTargets.mockResolvedValue(new Map([['r1', [{ currency: 'CHF', amount: 6.5 }]]]));

    await expect(service.quote({ currency: 'CHF', country: 'DE', weightKg: 1, goodsNet: 1 })).resolves.toMatchObject({
      net: 6.5,
    });
    catalogPrices.listForTargets.mockResolvedValue(new Map());
    await expect(service.quote({ currency: 'CHF', country: 'DE', weightKg: 1, goodsNet: 1 })).resolves.toMatchObject({
      net: 4.66,
    });
  });

  it('reports why goods cannot be shipped: country, weight or currency', async () => {
    const country = await service.quote({ currency: 'EUR', country: 'US', weightKg: 1, goodsNet: 1 });

    expect(country).toMatchObject({ status: 'unavailable', reason: 'country' });
    expect(() => service.assertShippable(country)).toThrow(BadRequestException);

    zones.ratesOf.mockResolvedValue([rate('r1', '5', '4.9')]);
    await expect(service.quote({ currency: 'EUR', country: 'DE', weightKg: 6, goodsNet: 1 })).resolves.toMatchObject({
      reason: 'weight',
    });

    currencyPricing.convert.mockRejectedValue(new Error('no rate'));
    await expect(service.quote({ currency: 'JPY', country: 'DE', weightKg: 1, goodsNet: 1 })).resolves.toMatchObject({
      reason: 'currency',
    });
  });
});

describe('pickRate', () => {
  it('prefers the smallest fitting bracket, the open bracket last', () => {
    const rates = [rate('open', null, '1'), rate('big', '10', '1'), rate('small', '2', '1')];

    expect(pickRate(rates, 2)?.id).toBe('small');
    expect(pickRate(rates, 2.001)?.id).toBe('big');
    expect(pickRate(rates, 100)?.id).toBe('open');
    expect(pickRate([rate('small', '2', '1')], 3)).toBeNull();
  });
});
