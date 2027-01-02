import { NetworkManagerEntriesRepository } from './network-manager-entries.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerEntriesRepository', () => {
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const repository = new NetworkManagerEntriesRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('builds rows of the current tenant without saving them', () => {
    expect(repository.build({ subscriptionId: 'sub-1', itemId: 'item-1' } as never)).toMatchObject({
      tenantId: 'tenant-a',
      itemId: 'item-1',
      ownerModule: null,
      ownerRef: null,
    });
    expect(table.save).not.toHaveBeenCalled();
  });

  it('finds and deletes the rows of an owner, all or those of one reference', async () => {
    await repository.listByItemIdAndOwner('item-1', 'interconnect', 'member-1');
    await repository.deleteByItemIdAndOwner('item-1', 'interconnect');

    expect(table.find.mock.calls[0][0].where).toEqual({
      itemId: 'item-1',
      ownerModule: 'interconnect',
      ownerRef: 'member-1',
      tenantId: 'tenant-a',
    });
    expect(table.delete).toHaveBeenCalledWith({
      itemId: 'item-1',
      ownerModule: 'interconnect',
      tenantId: 'tenant-a',
    });
  });

  it('does nothing without rows', async () => {
    await repository.saveMany([]);
    await repository.deleteByIds([]);

    expect(table.save).not.toHaveBeenCalled();
    expect(table.delete).not.toHaveBeenCalled();
  });
});
