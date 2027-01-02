import { NetworkManagerSummariesRepository } from './network-manager-summaries.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerSummariesRepository', () => {
  const at = new Date('2027-01-01T10:00:00Z');
  const summary = {
    toolingInstalled: true,
    firewallBackend: 'ufw',
    ruleCount: 2,
    interfaceCount: 3,
    dockerDetected: false,
  };
  const table = { create: jest.fn((row: object) => row), save: jest.fn(), findOne: jest.fn() };
  const repository = new NetworkManagerSummariesRepository(table as never);

  it('gives the stored state, or null before the first one', async () => {
    table.findOne.mockResolvedValueOnce({ ...summary, lastCollectedAt: at }).mockResolvedValueOnce(null);

    await expect(repository.findByItemId('item-1')).resolves.toEqual({
      ...summary,
      lastCollectedAt: at.toISOString(),
    });
    await expect(repository.findByItemId('item-1')).resolves.toBeNull();
  });

  it('replaces the row of the service', async () => {
    const existing = { itemId: 'item-1', ruleCount: 9 };

    table.findOne.mockResolvedValueOnce(existing);
    await repository.upsertSummary({ ...summary, itemId: 'item-1', subscriptionId: 'sub-1', lastCollectedAt: at });

    expect(table.save).toHaveBeenCalledWith(existing);
    expect(existing).toMatchObject({ ruleCount: 2, subscriptionId: 'sub-1' });
  });
});
