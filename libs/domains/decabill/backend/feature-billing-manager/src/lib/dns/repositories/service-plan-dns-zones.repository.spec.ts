import { runWithTenantId } from '@forepath/shared/backend';

import { ServicePlanDnsZonesRepository } from './service-plan-dns-zones.repository';

describe('ServicePlanDnsZonesRepository', () => {
  const manager = { delete: jest.fn(), save: jest.fn(), create: jest.fn((_type: unknown, row: unknown) => row) };
  const orm = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    delete: jest.fn(),
    manager: { transaction: (work: (m: typeof manager) => Promise<void>) => work(manager) },
  };
  const repository = new ServicePlanDnsZonesRepository(orm as never);
  const inTenant = <T>(read: () => Promise<T>): Promise<T> => runWithTenantId('tenant-a', read);

  beforeEach(() => jest.clearAllMocks());

  it('reads the plans of a zone, oldest first', async () => {
    await inTenant(() => repository.findByZoneId('zone-1'));

    expect(orm.find).toHaveBeenCalledWith({
      where: { zoneId: 'zone-1', tenantId: 'tenant-a' },
      order: { createdAt: 'ASC' },
    });
  });

  it('replaces the plans of a zone', async () => {
    await inTenant(() => repository.replaceForZone('zone-1', [{ planId: 'plan-1', labelMode: 'custom' }]));

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), { zoneId: 'zone-1', tenantId: 'tenant-a' });
    expect(manager.save).toHaveBeenCalledWith(expect.anything(), [
      { planId: 'plan-1', labelMode: 'custom', zoneId: 'zone-1', tenantId: 'tenant-a' },
    ]);
  });

  it('removes the zones of a plan without new ones', async () => {
    await inTenant(() => repository.replaceForPlan('plan-1', []));

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), { planId: 'plan-1', tenantId: 'tenant-a' });
    expect(manager.save).not.toHaveBeenCalled();
  });
});
