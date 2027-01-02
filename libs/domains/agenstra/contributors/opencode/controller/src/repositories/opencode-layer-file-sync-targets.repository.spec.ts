import { In } from 'typeorm';

import { OpencodeLayerFileSyncTargetsRepository } from './opencode-layer-file-sync-targets.repository';

describe('OpencodeLayerFileSyncTargetsRepository', () => {
  const table = { find: jest.fn(async () => [{ id: 't1' }]), findOne: jest.fn(async () => null), update: jest.fn() };
  const repository = new OpencodeLayerFileSyncTargetsRepository(table as never);

  it('reads a target with its file', async () => {
    await repository.findByFileAndAgent('file-1', 'agent-1');
    await repository.findWithFile('t1');

    expect(table.findOne.mock.calls).toEqual([
      [{ where: { fileId: 'file-1', agentId: 'agent-1' } }],
      [{ where: { id: 't1' }, relations: { file: true } }],
    ]);
  });

  it('lists waiting and failed targets, the oldest first', async () => {
    await expect(repository.listPendingIds(5)).resolves.toEqual(['t1']);
    expect(table.find).toHaveBeenCalledWith({
      where: { syncStatus: In(['pending', 'failed']) },
      order: { updatedAt: 'ASC' },
      take: 5,
      select: { id: true },
    });
  });

  it('lets failed files of an environment wait again', async () => {
    await repository.resetFailed('agent-1');

    expect(table.update).toHaveBeenCalledWith(
      { agentId: 'agent-1', syncStatus: 'failed' },
      { syncStatus: 'pending', lastError: null },
    );
  });
});
