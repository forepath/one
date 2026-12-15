import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AccountingFxService } from '../accounting/services/accounting-fx.service';

import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';
import { ProviderCatalogUnavailableException, ProviderServerTypesService } from './provider-server-types.service';

describe('ProviderServerTypesService', () => {
  let service: ProviderServerTypesService;
  const catalogDispatch = {
    getServerTypes: jest.fn(),
    catalogCurrency: jest.fn((providerId: string) => (providerId === 'digital-ocean' ? 'USD' : 'EUR')),
  };
  const fx = { findRate: jest.fn() };

  beforeEach(async () => {
    catalogDispatch.getServerTypes.mockReset();
    fx.findRate.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProviderServerTypesService,
        { provide: ProviderCatalogDispatchService, useValue: catalogDispatch },
        { provide: AccountingFxService, useValue: fx },
      ],
    }).compile();

    service = moduleRef.get(ProviderServerTypesService);
  });

  it('delegates to catalog dispatch', async () => {
    const serverTypes = [{ id: 'cx11', name: 'CX11', cores: 1, memory: 2, disk: 20 }];

    catalogDispatch.getServerTypes.mockResolvedValue(serverTypes);

    await expect(service.getServerTypes('hetzner')).resolves.toEqual(serverTypes);
    expect(catalogDispatch.getServerTypes).toHaveBeenCalledWith('hetzner', undefined);
  });

  it('maps provider failures to ProviderCatalogUnavailableException (still a 400)', async () => {
    catalogDispatch.getServerTypes.mockRejectedValueOnce(
      new BadRequestException('HETZNER_API_TOKEN environment variable is not set'),
    );

    const error = await service.getServerTypes('hetzner').catch((e) => e);

    expect(error).toBeInstanceOf(ProviderCatalogUnavailableException);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toBe('HETZNER_API_TOKEN environment variable is not set');
    expect(error.providerId).toBe('hetzner');
  });

  it('keeps raw (non-HTTP) provider errors out of the message', async () => {
    catalogDispatch.getServerTypes.mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.1:443'));

    const error = await service.getServerTypes('plugin-cloud').catch((e) => e);

    expect(error).toBeInstanceOf(ProviderCatalogUnavailableException);
    expect(error.message).toBe('The plugin-cloud server type catalog is unavailable');
  });

  it('returns empty array for unknown provider', async () => {
    catalogDispatch.getServerTypes.mockResolvedValue([]);

    await expect(service.getServerTypes('unknown')).resolves.toEqual([]);
  });

  it('returns EUR catalogs unchanged (same objects) without a rate lookup', async () => {
    const serverTypes = [
      {
        id: 'cx22',
        name: 'CX22',
        cores: 2,
        memory: 4,
        disk: 40,
        priceMonthly: 4.5123,
        priceHourly: 0.0072,
        currency: 'EUR',
      },
    ];

    catalogDispatch.getServerTypes.mockResolvedValue(serverTypes);

    const result = await service.getServerTypes('hetzner');

    expect(result).toEqual(serverTypes);
    expect(result[0]).toBe(serverTypes[0]);
    expect(fx.findRate).not.toHaveBeenCalled();
  });

  it('converts a USD catalog into EUR at today rate and keeps the original prices', async () => {
    catalogDispatch.getServerTypes.mockResolvedValue([
      {
        id: 's-1vcpu-1gb',
        name: 'S-1VCPU-1GB',
        cores: 1,
        memory: 1,
        disk: 25,
        priceMonthly: 6,
        priceHourly: 0.00893,
        currency: 'USD',
      },
      {
        id: 's-2vcpu-2gb',
        name: 'S-2VCPU-2GB',
        cores: 2,
        memory: 2,
        disk: 60,
        priceMonthly: 18,
        priceHourly: 0.02679,
        currency: 'USD',
      },
    ]);
    fx.findRate.mockResolvedValue({ rate: 1.2, rateDate: '2026-12-02', source: 'ecb' });

    const result = await service.getServerTypes('digital-ocean');

    expect(fx.findRate).toHaveBeenCalledTimes(1);
    expect(fx.findRate).toHaveBeenCalledWith('USD', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'EUR');
    expect(result[0]).toEqual(
      expect.objectContaining({
        priceMonthly: 5,
        priceHourly: 0.007442,
        currency: 'EUR',
        providerCurrency: 'USD',
        providerPriceMonthly: 6,
        providerPriceHourly: 0.00893,
      }),
    );
    expect(result[0].priceUnavailable).toBeUndefined();
    expect(result[1].priceMonthly).toBe(15);
  });

  it('uses the declared catalog currency when the types carry none', async () => {
    catalogDispatch.getServerTypes.mockResolvedValue([
      { id: 'a', name: 'A', cores: 1, memory: 1, disk: 1, priceMonthly: 10 },
    ]);
    fx.findRate.mockResolvedValue({ rate: 2, rateDate: '2026-12-02', source: 'ecb' });

    const [type] = await service.getServerTypes('digital-ocean');

    expect(type.priceMonthly).toBe(5);
    expect(type.providerCurrency).toBe('USD');
  });

  it('marks prices unavailable without a rate (never the USD amount as EUR)', async () => {
    catalogDispatch.getServerTypes.mockResolvedValue([
      {
        id: 's-1vcpu-1gb',
        name: 'S',
        cores: 1,
        memory: 1,
        disk: 25,
        priceMonthly: 6,
        priceHourly: 0.00893,
        currency: 'USD',
      },
    ]);
    fx.findRate.mockResolvedValue(null);

    const [type] = await service.getServerTypes('digital-ocean');

    expect(type.priceMonthly).toBeUndefined();
    expect(type.priceHourly).toBeUndefined();
    expect(type).toEqual(
      expect.objectContaining({
        priceUnavailable: true,
        currency: 'EUR',
        providerCurrency: 'USD',
        providerPriceMonthly: 6,
      }),
    );
  });

  it('reports converted catalogs', () => {
    expect(service.isConvertedCatalog('digital-ocean')).toBe(true);
    expect(service.isConvertedCatalog('hetzner')).toBe(false);
  });
});
