import { OpencodeLayerFilesResetService } from './opencode-layer-files-reset.service';

describe('OpencodeLayerFilesResetService', () => {
  const owner = { scope: 'workspace' as const, clientId: 'c1' };
  const setup = (files: object[]) => {
    const sync = {
      listClientIds: jest.fn(async () => ['c1']),
      findAgents: jest.fn(async (): Promise<{ id: string }[] | null> => [{ id: 'a1' }]),
      emitToAgent: jest.fn(),
    };
    const container = {
      deleteSystemFileOrDirectory: jest.fn(async () => undefined),
      listSystemDirectory: jest.fn(async (_clientId: string, _agentId: string, path: string) =>
        path === '/opt/skills'
          ? [
              { name: 'old', type: 'directory', path: '' },
              { name: 'keep.md', type: 'file', path: '/opt/skills/keep.md' },
            ]
          : [{ name: 'deep.md', type: 'file', path: '' }],
      ),
    };
    const service = new OpencodeLayerFilesResetService(
      { listAtOrBelowInAllLayers: jest.fn(async () => files) } as never,
      sync as never,
      container as never,
    );

    return { service, sync, container };
  };

  it('deletes the whole path when no other layer has something in it', async () => {
    const own = { path: '/opt/skills', scope: 'workspace', clientId: 'c1' };
    const { service, sync, container } = setup([own, { path: '/opt/skills/x', scope: 'workspace', clientId: 'c2' }]);

    container.deleteSystemFileOrDirectory.mockRejectedValue(new Error('not found'));
    await service.resetPath({ ...owner, path: '/opt/skills' });

    expect(container.deleteSystemFileOrDirectory.mock.calls).toEqual([['c1', 'a1', '/opt/skills']]);
    expect(sync.emitToAgent).toHaveBeenCalledWith([own], 'c1', 'a1');
  });

  it('otherwise deletes only what no layer knows, the deepest paths first', async () => {
    const { service, container } = setup([{ path: '/opt/skills/keep.md', scope: 'global', clientId: null }]);

    await service.resetPath({ ...owner, path: '/opt/skills' });

    expect(container.deleteSystemFileOrDirectory.mock.calls).toEqual([
      ['c1', 'a1', '/opt/skills/old/deep.md'],
      ['c1', 'a1', '/opt/skills/old'],
    ]);
  });

  it('skips workspaces that do not answer', async () => {
    const { service, sync, container } = setup([]);

    sync.findAgents.mockResolvedValue(null);
    await service.resetPath({ ...owner, path: '/opt/skills' });
    sync.listClientIds.mockResolvedValue([]);
    await service.resetPath({ ...owner, path: '/opt/skills' });

    expect(container.deleteSystemFileOrDirectory).not.toHaveBeenCalled();
  });
});
