import { UpdateManagerSummariesRepository } from './update-manager-summaries.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('UpdateManagerSummariesRepository', () => {
  const table = { findOne: jest.fn(), create: jest.fn((value: object) => value), save: jest.fn() };
  const repository = new UpdateManagerSummariesRepository(table as never);

  it('reads and creates the row of a service for the current tenant', async () => {
    table.findOne.mockResolvedValue(null);
    await repository.upsert({ itemId: 'item', pendingCount: 2 } as never);

    expect(table.findOne).toHaveBeenCalledWith({ where: { itemId: 'item', tenantId: 'tenant-a' } });
    expect(table.save).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item', tenantId: 'tenant-a', pendingCount: 2 }),
    );
  });
});
