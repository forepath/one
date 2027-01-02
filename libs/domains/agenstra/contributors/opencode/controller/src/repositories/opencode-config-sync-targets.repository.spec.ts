import { In } from 'typeorm';

import { OpencodeConfigSyncTargetsRepository } from './opencode-config-sync-targets.repository';

describe('OpencodeConfigSyncTargetsRepository', () => {
  const table = { find: jest.fn(async () => [{ id: 't1' }]), findOne: jest.fn(async () => null), delete: jest.fn() };
  const repository = new OpencodeConfigSyncTargetsRepository(table as never);

  it('lists waiting and failed targets, the oldest first', async () => {
    await expect(repository.listPendingIds(5)).resolves.toEqual(['t1']);
    expect(table.find).toHaveBeenCalledWith({
      where: { syncStatus: In(['pending', 'failed']) },
      order: { updatedAt: 'ASC' },
      take: 5,
      select: { id: true },
    });
    await repository.listPendingIds(5, 'client-1');
    expect(table.find).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { clientId: 'client-1', syncStatus: In(['pending', 'failed']) } }),
    );
  });

  it('reads one target by its id or its environment', async () => {
    await repository.findById('t1');
    await repository.findByAgentId('agent-1');

    expect(table.findOne.mock.calls).toEqual([[{ where: { id: 't1' } }], [{ where: { agentId: 'agent-1' } }]]);
  });

  it('deletes the target of one environment', async () => {
    await repository.delete({ clientId: 'client-1', agentId: 'agent-1' });

    expect(table.delete).toHaveBeenCalledWith({ clientId: 'client-1', agentId: 'agent-1' });
  });
});
