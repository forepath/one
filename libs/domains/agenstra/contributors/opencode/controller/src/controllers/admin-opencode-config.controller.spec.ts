import { ForbiddenException } from '@nestjs/common';

import { AdminOpencodeConfigController } from './admin-opencode-config.controller';

describe('AdminOpencodeConfigController', () => {
  const editor = { getGlobal: jest.fn(async () => ({})), putGlobal: jest.fn(async () => ({})) };
  const access = { ensureAdministrator: jest.fn(), findUserId: jest.fn(() => 'admin-1') };
  const controller = new AdminOpencodeConfigController(editor as never, access as never);
  const request = {};

  beforeEach(() => jest.clearAllMocks());

  it('saves with the id of the administrator', async () => {
    await controller.get(request);
    await controller.put({ config: {} }, request);

    expect(editor.getGlobal).toHaveBeenCalledTimes(1);
    expect(editor.putGlobal).toHaveBeenCalledWith({ config: {} }, 'admin-1');
  });

  it('refuses everybody else', async () => {
    access.ensureAdministrator.mockImplementation(() => {
      throw new ForbiddenException('Admin only');
    });

    await expect(controller.get(request)).rejects.toThrow('Admin only');
    await expect(controller.put({}, request)).rejects.toThrow('Admin only');
    expect(editor.getGlobal).not.toHaveBeenCalled();
    expect(editor.putGlobal).not.toHaveBeenCalled();
  });
});
