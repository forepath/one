import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import { sha256Hex } from '../utils/opencode-layer-file-path.utils';

import { OpencodeLayerFilesSyncService } from './opencode-layer-files-sync.service';

describe('OpencodeLayerFilesSyncService', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const agentId = '22222222-2222-4222-8222-222222222222';
  const file = (
    path: string,
    content: string,
    rest: Partial<OpencodeLayerFileEntity> = {},
  ): OpencodeLayerFileEntity => ({
    id: `id-${path}`,
    scope: 'global',
    clientId: null,
    path,
    entryKind: 'file',
    content,
    contentSha: sha256Hex(content),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...rest,
  });
  const setup = (target: Record<string, unknown> | null = null) => {
    const files = {
      listForClient: jest.fn(async () => [
        file('g.md', 'g'),
        file('w.md', 'w', { scope: 'workspace', clientId }),
        file('docs', '', { entryKind: 'directory' }),
      ]),
    };
    const targets = {
      findByFileAndAgent: jest.fn(async () => target),
      findWithFile: jest.fn(),
      create: jest.fn((row: object) => row),
      save: jest.fn(async (row: object) => row),
      resetFailed: jest.fn(),
      listPendingIds: jest.fn(async () => ['t1']),
    };
    const environments = { getClientAgents: jest.fn(async (): Promise<{ id: string }[]> => [{ id: agentId }]) };
    const container = { writeSystemFile: jest.fn(), createSystemFileOrDirectory: jest.fn() };
    const notices = { publishAgentConfigSyncFailed: jest.fn() };
    const service = new OpencodeLayerFilesSyncService(
      files as never,
      targets as never,
      { findAllIds: jest.fn(async () => [clientId]) },
      environments,
      container as never,
      notices as never,
    );

    return { service, files, targets, environments, container, notices };
  };

  it('brings folders and the files of both layers to one environment', async () => {
    const { service, files, container } = setup();

    await service.emitAllForAgent(clientId, agentId);

    expect(files.listForClient).toHaveBeenCalledWith(clientId);
    expect(container.writeSystemFile).toHaveBeenCalledTimes(2);
    expect(container.writeSystemFile).toHaveBeenCalledWith(
      clientId,
      agentId,
      'g.md',
      Buffer.from('g', 'utf8'),
      expect.any(Object),
    );
    expect(container.createSystemFileOrDirectory.mock.invocationCallOrder[0]).toBeLessThan(
      container.writeSystemFile.mock.invocationCallOrder[0],
    );
  });

  it('tries failed files again after a start', async () => {
    const { service, targets, container } = setup();

    await service.resetFailedAndEmitAllForAgent(clientId, agentId);

    expect(targets.resetFailed).toHaveBeenCalledWith(agentId);
    expect(targets.resetFailed.mock.invocationCallOrder[0]).toBeLessThan(
      container.writeSystemFile.mock.invocationCallOrder[0],
    );
  });

  it('reports an error once and without its message', async () => {
    const target = { syncStatus: 'pending', lastError: null, syncedSha: null };
    const { service, targets, container, notices } = setup(target);
    const changed = file('g.md', 'g');

    targets.findWithFile.mockResolvedValue({ file: changed, clientId, agentId });
    container.writeSystemFile.mockRejectedValue(new Error('no route to worker-7'));

    await service.syncTargetById('t1');
    await service.syncTargetById('t1');

    expect(target).toMatchObject({ syncStatus: 'failed', lastError: 'no route to worker-7' });
    expect(notices.publishAgentConfigSyncFailed.mock.calls).toEqual([
      [{ clientId, agentId, revision: changed.contentSha, target: 'files', code: 'emit_failed' }],
    ]);
  });

  it('does not write old workspace files outside of the allowed folders', async () => {
    const target = { syncStatus: 'pending', lastError: null };
    const { service, container } = setup(target);

    await service.emitToAgent([file('/etc/passwd', 'x', { scope: 'workspace', clientId })], clientId, agentId);

    expect(container.writeSystemFile).not.toHaveBeenCalled();
    expect(target).toMatchObject({ lastError: 'Workspace layer path is outside the allowed roots' });
  });

  it('reads the environments page by page, and skips a workspace that does not answer', async () => {
    const { service, environments } = setup();
    const page = Array.from({ length: 100 }, (_, index) => ({ id: `a${index}` }));

    environments.getClientAgents.mockResolvedValueOnce(page).mockResolvedValueOnce([{ id: 'last' }]);
    await expect(service.findAgents(clientId, 'test')).resolves.toHaveLength(101);
    expect(environments.getClientAgents).toHaveBeenLastCalledWith(clientId, 100, 100);

    environments.getClientAgents.mockRejectedValueOnce(new Error('offline'));
    await expect(service.findAgents(clientId, 'test')).resolves.toBeNull();
  });

  it('ignores targets that are gone', async () => {
    const { service, targets, container } = setup();

    targets.findWithFile.mockResolvedValue(null);
    await service.syncTargetById('t1');

    await expect(service.listPendingTargetIds(5)).resolves.toEqual(['t1']);
    await expect(service.listClientIds({ scope: 'workspace', clientId: null })).resolves.toEqual([]);
    expect(container.writeSystemFile).not.toHaveBeenCalled();
  });
});
