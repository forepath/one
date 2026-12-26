import { runWithTenantId } from '@forepath/shared/backend';
import { In } from 'typeorm';

import { ServicePlanPriceVariantsRepository } from './service-plan-price-variants.repository';

describe('ServicePlanPriceVariantsRepository', () => {
  const inTransaction = { upsert: jest.fn(), delete: jest.fn() };
  const typeorm = {
    find: jest.fn(),
    findOne: jest.fn(),
    manager: { transaction: jest.fn(async (work: (manager: unknown) => unknown) => await work(manager)) },
  };
  const manager = { getRepository: () => inTransaction };
  const repository = new ServicePlanPriceVariantsRepository(typeorm as never);
  const rowOf = (serverType: string) => ({
    providerId: 'hetzner',
    region: 'fsn1',
    serverType,
    basePrice: '4.0000',
    providerPrice: '4.0000',
    providerCurrency: 'EUR',
    isAvailable: true,
    runDate: '2026-12-02',
  });

  beforeEach(() => jest.clearAllMocks());

  it('reads prices of the current tenant only', async () => {
    typeorm.find.mockResolvedValue([]);
    typeorm.findOne.mockResolvedValue(null);

    await runWithTenantId('tenant-a', async () => {
      await repository.findByPlanId('plan-1');
      await repository.findOne('plan-1', rowOf('cx23'));
    });

    expect(typeorm.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { servicePlanId: 'plan-1', tenantId: 'tenant-a' } }),
    );
    // Exactly this combination: never the price of another region or provider.
    expect(typeorm.findOne).toHaveBeenCalledWith({
      where: {
        servicePlanId: 'plan-1',
        tenantId: 'tenant-a',
        providerId: 'hetzner',
        region: 'fsn1',
        serverType: 'cx23',
      },
    });
  });

  it('writes a run in one transaction and in chunks, and deletes what is gone', async () => {
    const rows = Array.from({ length: 501 }, (_, index) => rowOf(`type-${index}`));

    await runWithTenantId('tenant-a', () => repository.saveRun('plan-1', rows, ['old-1']));

    expect(typeorm.manager.transaction).toHaveBeenCalledTimes(1);
    expect(inTransaction.upsert.mock.calls.map(([chunk]) => chunk.length)).toEqual([500, 1]);
    expect(inTransaction.upsert).toHaveBeenLastCalledWith(
      [{ ...rowOf('type-500'), servicePlanId: 'plan-1', tenantId: 'tenant-a' }],
      ['servicePlanId', 'providerId', 'region', 'serverType'],
    );
    expect(inTransaction.delete).toHaveBeenCalledWith({
      id: In(['old-1']),
      servicePlanId: 'plan-1',
      tenantId: 'tenant-a',
    });
  });

  it('deletes nothing when every combination is still there', async () => {
    await runWithTenantId('tenant-a', () => repository.saveRun('plan-1', [rowOf('cx23')], []));

    expect(inTransaction.delete).not.toHaveBeenCalled();
  });
});
