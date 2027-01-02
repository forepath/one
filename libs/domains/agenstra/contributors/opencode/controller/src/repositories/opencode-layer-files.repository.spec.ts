import { IsNull, Like } from 'typeorm';

import { OpencodeLayerFilesRepository } from './opencode-layer-files.repository';

describe('OpencodeLayerFilesRepository', () => {
  const table = { find: jest.fn(async () => [] as object[]), findOne: jest.fn(async () => null), remove: jest.fn() };
  const repository = new OpencodeLayerFilesRepository(table as never);
  const global = { scope: 'global' as const, clientId: null };
  const workspace = { scope: 'workspace' as const, clientId: 'client-1' };

  beforeEach(() => jest.clearAllMocks());

  it('keeps the layers apart', async () => {
    await repository.findByPath({ ...global, path: 'a.md' });
    await repository.findByPath({ ...workspace, path: 'a.md' });

    expect(table.findOne.mock.calls).toEqual([
      [{ where: { scope: 'global', clientId: IsNull(), path: 'a.md' } }],
      [{ where: { scope: 'workspace', clientId: 'client-1', path: 'a.md' } }],
    ]);
  });

  it('lists one layer by the start of the path', async () => {
    await repository.listByPathPrefix(workspace, 'skills/');
    await repository.listByPathPrefix(global, '');

    expect(table.find.mock.calls).toEqual([
      [{ where: { ...workspace, path: Like('skills/%') } }],
      [{ where: { scope: 'global', clientId: IsNull(), path: Like('%') } }],
    ]);
  });

  it('tells whether a folder is empty', async () => {
    table.find.mockResolvedValueOnce([{ id: 'x' }]);

    await expect(repository.hasEntriesBelow({ ...workspace, path: 'skills' })).resolves.toBe(true);
    await expect(repository.hasEntriesBelow({ ...workspace, path: 'skills' })).resolves.toBe(false);
  });

  it('finds a path in all layers', async () => {
    table.find.mockResolvedValueOnce([{ id: 'folder' }]).mockResolvedValueOnce([{ id: 'file' }]);

    await expect(repository.listAtOrBelowInAllLayers('skills')).resolves.toEqual([{ id: 'folder' }, { id: 'file' }]);
  });

  it('lists the files for all workspaces together with those of one', async () => {
    await repository.listForClient('client-1');

    expect(table.find).toHaveBeenCalledWith({ where: [{ scope: 'global', clientId: IsNull() }, workspace] });
  });
});
