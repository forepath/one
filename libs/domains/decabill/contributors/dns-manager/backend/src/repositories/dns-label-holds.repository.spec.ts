import { DnsLabelHoldsRepository } from './dns-label-holds.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DnsLabelHoldsRepository', () => {
  const table = {
    findOne: jest.fn(),
    create: (row: object) => row,
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
  };
  const repository = new DnsLabelHoldsRepository(table as never);
  const hold = { zoneId: 'zone-1', label: 'acme', subscriptionId: 'sub-1', expiresAt: new Date() };

  beforeEach(() => jest.clearAllMocks());

  it('keeps one hold per service and zone and drops expired ones', async () => {
    await expect(repository.replace(hold)).resolves.toEqual({ ...hold, tenantId: 'tenant-a' });

    expect(table.delete.mock.calls.map(([where]) => where)).toEqual([
      { zoneId: 'zone-1', subscriptionId: 'sub-1', tenantId: 'tenant-a' },
      { zoneId: 'zone-1', tenantId: 'tenant-a', expiresAt: expect.objectContaining({ _type: 'lessThanOrEqual' }) },
    ]);
  });

  it('only finds holds of the tenant that are still valid', async () => {
    await repository.findActive('zone-1', 'acme');

    expect(table.findOne).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-a',
        expiresAt: expect.objectContaining({ _type: 'moreThan' }),
      }),
    });
  });

  it('releases only the hold of the service', async () => {
    await repository.release('zone-1', 'acme', 'sub-1');

    expect(table.delete).toHaveBeenCalledWith({
      zoneId: 'zone-1',
      label: 'acme',
      subscriptionId: 'sub-1',
      tenantId: 'tenant-a',
    });
  });
});
