import { ForbiddenException } from '@nestjs/common';

import { ClientOpencodeLayerFilesController } from './client-opencode-layer-files.controller';

describe('ClientOpencodeLayerFilesController', () => {
  const files = {
    listWorkspace: jest.fn(async () => ({})),
    createWorkspace: jest.fn(async () => ({})),
    ensureWorkspace: jest.fn(async () => ({})),
    getWorkspace: jest.fn(async () => ({})),
    putWorkspace: jest.fn(async () => ({})),
    deleteWorkspace: jest.fn(async () => undefined),
  };
  const access = { ensureManagementAccess: jest.fn(async () => undefined) };
  const controller = new ClientOpencodeLayerFilesController(files as never, access as never);
  const request = {};
  const callAll = [
    () => controller.list('c', undefined, request),
    () => controller.create('c', { path: 'docs' }, request),
    () => controller.ensure('c', { path: 'docs', entryKind: 'directory' }, request),
    () => controller.get('c', ['skills', 'a.md'], request),
    () => controller.put('c', ['skills', 'a.md'], {}, request),
    () => controller.delete('c', 'a.md', request),
  ];

  beforeEach(() => jest.clearAllMocks());

  it('joins the parts of the path', async () => {
    for (const call of callAll) await call();

    expect(files.listWorkspace).toHaveBeenCalledWith('c', '.');
    expect(files.createWorkspace).toHaveBeenCalledWith('c', { path: 'docs' });
    expect(files.ensureWorkspace).toHaveBeenCalledWith('c', 'docs', 'directory');
    expect(files.getWorkspace).toHaveBeenCalledWith('c', 'skills/a.md');
    expect(files.putWorkspace).toHaveBeenCalledWith('c', 'skills/a.md', '');
    expect(files.deleteWorkspace).toHaveBeenCalledWith('c', 'a.md');
    await expect(controller.delete('c', 'a.md', request)).resolves.toEqual({ ok: true });
  });

  it('checks the access first', async () => {
    access.ensureManagementAccess.mockRejectedValue(new ForbiddenException());

    for (const call of callAll) await expect(call()).rejects.toThrow(ForbiddenException);

    for (const service of Object.values(files)) expect(service).not.toHaveBeenCalled();
  });
});
