import { BadRequestException } from '@nestjs/common';

import { BackorderStatus } from '../entities/backorder.entity';
import { BackordersRepository } from '../repositories/backorders.repository';

import { BackorderService } from './backorder.service';

describe('BackorderService cancel', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  } as unknown as BackordersRepository;
  const service = new BackorderService(
    backordersRepository,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { requiresProvisioning: jest.fn().mockReturnValue(false) } as never,
    { getProvider: jest.fn() } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('cancels pending backorders', async () => {
    backordersRepository.findByIdOrThrow = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.PENDING });
    backordersRepository.update = jest.fn().mockResolvedValue({ id: 'bo-1', status: BackorderStatus.CANCELLED });

    const result = await service.cancel('bo-1');

    expect(result.status).toBe(BackorderStatus.CANCELLED);
  });

  it('rejects cancelling fulfilled backorders', async () => {
    backordersRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValue({ id: 'bo-1', status: BackorderStatus.FULFILLED });

    await expect(service.cancel('bo-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('BackorderService retry guard', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  } as unknown as BackordersRepository;
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const provisioningService = {
    provision: jest.fn(),
  } as unknown as never;
  const service = new BackorderService(
    backordersRepository,
    {} as never,
    servicePlansRepository,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    provisioningService,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { requiresProvisioning: jest.fn().mockReturnValue(false) } as never,
    { getProvider: jest.fn() } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips provisioning for a cancelled backorder', async () => {
    backordersRepository.findByIdOrThrow = jest
      .fn()
      .mockResolvedValue({ id: 'bo-1', status: BackorderStatus.CANCELLED });

    const result = await service.retry('bo-1');

    expect(result.status).toBe(BackorderStatus.CANCELLED);
    expect((servicePlansRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow).not.toHaveBeenCalled();
    expect((provisioningService as { provision: jest.Mock }).provision).not.toHaveBeenCalled();
  });
});

describe('BackorderService server type validation', () => {
  const backordersRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  } as unknown as BackordersRepository;
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const serviceTypesRepository = {
    findByIdOrThrow: jest.fn(),
  } as unknown as never;
  const service = new BackorderService(
    backordersRepository,
    {} as never,
    servicePlansRepository,
    serviceTypesRepository,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { requiresProvisioning: jest.fn().mockReturnValue(false) } as never,
    { getProvider: jest.fn().mockReturnValue(undefined) } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects retry when customer server type is not in allowedServerTypes', async () => {
    backordersRepository.findByIdOrThrow = jest.fn().mockResolvedValue({
      id: 'bo-1',
      status: BackorderStatus.PENDING,
      userId: 'user-1',
      planId: 'plan-1',
      requestedConfigSnapshot: { serverType: 'cx99' },
    });
    (servicePlansRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      serviceTypeId: 'st-1',
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11'],
      providerConfigDefaults: {},
    });
    (serviceTypesRepository as { findByIdOrThrow: jest.Mock }).findByIdOrThrow.mockResolvedValue({
      id: 'st-1',
      provider: 'other',
      configSchema: {},
    });

    await expect(service.retry('bo-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('BackorderService mapToResponse currency', () => {
  const plan = { id: 'plan-1', name: 'Cloud', serviceTypeId: 'type-1', taxCategory: 'standard', basePrice: '10' };
  const serviceType = { id: 'type-1', provider: 'hetzner', providerDefaults: {} };
  const row = {
    id: 'bo-1',
    userId: 'user-1',
    serviceTypeId: 'type-1',
    planId: 'plan-1',
    status: BackorderStatus.PENDING,
    requestedConfigSnapshot: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const taxContext = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        invoiceNote: '',
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  };
  const computeLines = jest.fn((lines: Array<{ unitPriceNet: number }>) => ({
    totalGross: Math.round(lines[0].unitPriceNet * 119) / 100,
    lines: [{ taxRate: 19 }],
    taxTotal: 0,
  }));
  const customerCurrency = { resolve: jest.fn() };
  const planPeriodNet = jest.fn();

  function service() {
    return new BackorderService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { getServerTypes: jest.fn().mockResolvedValue([]) } as never,
      { calculate: jest.fn().mockReturnValue({ totalPrice: 10 }) } as never,
      { computeLines } as never,
      taxContext as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      customerCurrency as never,
      { planPeriodNet } as never,
    );
  }

  beforeEach(() => jest.clearAllMocks());

  it('keeps EUR backorders on the EUR price', async () => {
    customerCurrency.resolve.mockResolvedValue('EUR');

    const result = await service().mapToResponse(row as never, plan as never, serviceType as never);

    expect(result).toEqual(expect.objectContaining({ currency: 'EUR', periodTotalPrice: 11.9 }));
    expect(planPeriodNet).not.toHaveBeenCalled();
  });

  it('prices backorders in the customer currency', async () => {
    customerCurrency.resolve.mockResolvedValue('USD');
    planPeriodNet.mockResolvedValue(11);

    const result = await service().mapToResponse(row as never, plan as never, serviceType as never);

    expect(planPeriodNet).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }));
    expect(result).toEqual(expect.objectContaining({ currency: 'USD', periodTotalPrice: 13.09 }));
  });
});
