import { runWithTenantId } from '@forepath/shared/backend';
import { NotFoundException } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';

import { DnsZonesRepository } from './dns-zones.repository';

describe('DnsZonesRepository', () => {
  const orm = {
    create: jest.fn((row: unknown) => row),
    save: jest.fn(async (row: unknown) => row),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
  };
  const repository = new DnsZonesRepository(orm as never);
  const inTenant = <T>(read: () => Promise<T>): Promise<T> => runWithTenantId('tenant-a', read);

  beforeEach(() => jest.clearAllMocks());

  it('answers 404 for a zone of another tenant', async () => {
    await expect(inTenant(() => repository.findByIdOrThrow('zone-1'))).rejects.toThrow(NotFoundException);
    expect(orm.findOne).toHaveBeenCalledWith({ where: { id: 'zone-1', tenantId: 'tenant-a' } });
  });

  it('counts domains at the operator and in own accounts apart', async () => {
    const where = { ownerUserId: 'user-1', kind: 'customer', tenantId: 'tenant-a' };

    await inTenant(() => repository.countByOwner('user-1'));
    await inTenant(() => repository.countByOwner('user-1', 'account'));

    expect(orm.count).toHaveBeenNthCalledWith(1, { where: { ...where, customerDnsAccountId: IsNull() } });
    expect(orm.count).toHaveBeenNthCalledWith(2, { where: { ...where, customerDnsAccountId: Not(IsNull()) } });
  });

  it('announces an activation once', async () => {
    orm.update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

    await expect(inTenant(() => repository.markActivated('zone-1', new Date()))).resolves.toBe(true);
    await expect(inTenant(() => repository.markActivated('zone-1', new Date()))).resolves.toBe(false);
  });

  it('keeps what the provider says only for the same reference', async () => {
    const at = new Date('2026-01-01T00:00:00Z');

    orm.update.mockResolvedValue({ affected: 0 });

    await expect(
      inTenant(() =>
        repository.saveProviderState(
          { id: 'zone-1', providerZoneRef: 'ref-1' },
          { status: 'active', nameservers: ['ns1.example.com'] },
          at,
        ),
      ),
    ).resolves.toBe(false);
    expect(orm.update).toHaveBeenCalledWith(
      { id: 'zone-1', providerZoneRef: 'ref-1', tenantId: 'tenant-a' },
      { status: 'active', nameservers: ['ns1.example.com'], lastVerifiedAt: at, lastCheckedAt: at },
    );
  });

  it('writes only within the tenant', async () => {
    await expect(inTenant(() => repository.save({ id: 'zone-2', tenantId: 'tenant-b' } as never))).rejects.toThrow(
      NotFoundException,
    );

    await inTenant(() => repository.clearServiceHostnameFlag('zone-1'));

    expect(orm.update).toHaveBeenCalledWith(
      { tenantId: 'tenant-a', isServiceHostnameZone: true, id: Not('zone-1') },
      { isServiceHostnameZone: false },
    );
  });
});
