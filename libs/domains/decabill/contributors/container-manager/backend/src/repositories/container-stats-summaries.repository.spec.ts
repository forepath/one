import { ContainerStatsSummariesRepository } from './container-stats-summaries.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerStatsSummariesRepository', () => {
  const table = { findOne: jest.fn(), create: jest.fn((row: object) => ({ ...row })), save: jest.fn() };
  const repository = new ContainerStatsSummariesRepository(table as never);
  const summary = {
    itemId: 'item-1',
    subscriptionId: 'sub-1',
    containerCount: 2,
    healthyCount: 1,
    lastCollectedAt: new Date(0),
  };

  beforeEach(() => jest.clearAllMocks());

  it('creates one row per service and changes it from then on', async () => {
    table.findOne.mockResolvedValueOnce(null);
    await repository.upsertSummary(summary);
    expect(table.save).toHaveBeenLastCalledWith({ ...summary, tenantId: 'tenant-a' });

    const existing = { id: 'row', containerCount: 9 };

    table.findOne.mockResolvedValueOnce(existing);
    await repository.upsertSummary(summary);
    expect(table.create).toHaveBeenCalledTimes(1);
    expect(table.save).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'row', containerCount: 2 }));
  });

  it('shows only the counts and the time', async () => {
    table.findOne.mockResolvedValueOnce(summary).mockResolvedValueOnce(null);

    await expect(repository.findByItemId('item-1')).resolves.toEqual({
      containerCount: 2,
      healthyCount: 1,
      lastCollectedAt: '1970-01-01T00:00:00.000Z',
    });
    await expect(repository.findByItemId('item-2')).resolves.toBeNull();
  });
});
