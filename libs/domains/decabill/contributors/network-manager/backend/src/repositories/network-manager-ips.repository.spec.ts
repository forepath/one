import { NetworkManagerIpsRepository } from './network-manager-ips.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerIpsRepository', () => {
  const table = { update: jest.fn().mockResolvedValue({ affected: 1 }), findOne: jest.fn() };
  const repository = new NetworkManagerIpsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('starts a run with an id, and voids a requested removal with an installation', async () => {
    const runId = await repository.beginRun('item-1', ['off', 'failed'], 'installing');

    expect(table.update.mock.calls[0]).toEqual([
      expect.objectContaining({ itemId: 'item-1', tenantId: 'tenant-a' }),
      expect.objectContaining({ status: 'installing', runId, removalRequestedAt: null }),
    ]);
    await repository.beginRun('item-1', ['active'], 'removing');
    expect(table.update.mock.calls[1][1]).not.toHaveProperty('removalRequestedAt');
  });

  it('starts nothing when another process was faster', async () => {
    table.update.mockResolvedValueOnce({ affected: 0 });

    await expect(repository.beginRun('item-1', ['off'], 'installing')).resolves.toBeNull();
  });

  it('ends only the own run', async () => {
    await repository.finishRun('item-1', 'run-1', 'failed', 'x'.repeat(400));

    expect(table.update).toHaveBeenCalledWith(
      { itemId: 'item-1', runId: 'run-1', tenantId: 'tenant-a' },
      expect.objectContaining({ status: 'failed', error: 'x'.repeat(300), runId: null, heartbeatAt: null }),
    );
    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.beat('item-1', 'run-1')).resolves.toBe(false);
  });
});
