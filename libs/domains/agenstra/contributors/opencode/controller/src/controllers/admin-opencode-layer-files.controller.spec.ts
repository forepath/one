import { ForbiddenException } from '@nestjs/common';

import { AdminOpencodeLayerFilesController } from './admin-opencode-layer-files.controller';

describe('AdminOpencodeLayerFilesController', () => {
  const files = {
    listGlobal: jest.fn(async () => ({})),
    createGlobal: jest.fn(async () => ({})),
    ensureGlobal: jest.fn(async () => ({})),
    getGlobal: jest.fn(async () => ({})),
    putGlobal: jest.fn(async () => ({})),
    deleteGlobal: jest.fn(async () => undefined),
  };
  const access = { ensureAdministrator: jest.fn() };
  const controller = new AdminOpencodeLayerFilesController(files as never, access as never);
  const request = {};
  const callAll = [
    () => controller.list(undefined, request),
    () => controller.create({ path: 'docs' }, request),
    () => controller.ensure({ path: 'docs', entryKind: 'directory' }, request),
    () => controller.get(['skills', 'a.md'], request),
    () => controller.put(['skills', 'a.md'], {}, request),
    () => controller.delete('a.md', request),
  ];

  beforeEach(() => jest.clearAllMocks());

  it('joins the parts of the path', async () => {
    for (const call of callAll) await call();

    expect(files.listGlobal).toHaveBeenCalledWith('.');
    expect(files.createGlobal).toHaveBeenCalledWith({ path: 'docs' });
    expect(files.ensureGlobal).toHaveBeenCalledWith('docs', 'directory');
    expect(files.getGlobal).toHaveBeenCalledWith('skills/a.md');
    expect(files.putGlobal).toHaveBeenCalledWith('skills/a.md', '');
    expect(files.deleteGlobal).toHaveBeenCalledWith('a.md');
    await expect(controller.delete('a.md', request)).resolves.toEqual({ ok: true });
  });

  it('checks the access first', async () => {
    access.ensureAdministrator.mockImplementation(() => {
      throw new ForbiddenException('Admin only');
    });

    for (const call of callAll) await expect(call()).rejects.toThrow(ForbiddenException);

    for (const service of Object.values(files)) expect(service).not.toHaveBeenCalled();
  });
});
