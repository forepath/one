import { ForbiddenException } from '@nestjs/common';

import { ClientOpencodeConfigController } from './client-opencode-config.controller';

describe('ClientOpencodeConfigController', () => {
  const editor = {
    getWorkspace: jest.fn(async () => ({})),
    putWorkspace: jest.fn(async () => ({})),
    getEnvironment: jest.fn(async () => ({})),
    putEnvironment: jest.fn(async () => ({})),
  };
  const manager = { listAgents: jest.fn(async () => ({})), listCommands: jest.fn(async () => ({})) };
  const access = { ensureManagementAccess: jest.fn(async () => undefined), findUserId: jest.fn(() => 'user-1') };
  const controller = new ClientOpencodeConfigController(editor as never, manager as never, access as never);
  const request = {};
  const callAll = [
    () => controller.getWorkspace('c', request),
    () => controller.putWorkspace('c', {}, request),
    () => controller.getAgent('c', 'a', request),
    () => controller.putAgent('c', 'a', {}, request),
    () => controller.listAgentAgents('c', 'a', request),
    () => controller.listAgentCommands('c', 'a', request),
  ];

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on with the id of the user', async () => {
    for (const call of callAll) await call();

    expect(editor.getWorkspace).toHaveBeenCalledWith('c');
    expect(editor.putWorkspace).toHaveBeenCalledWith('c', {}, 'user-1');
    expect(editor.getEnvironment).toHaveBeenCalledWith('c', 'a');
    expect(editor.putEnvironment).toHaveBeenCalledWith('c', 'a', {}, 'user-1');
    expect(manager.listAgents).toHaveBeenCalledWith('c', 'a');
    expect(manager.listCommands).toHaveBeenCalledWith('c', 'a');
  });

  it('asks for access to the workspace first', async () => {
    access.ensureManagementAccess.mockRejectedValue(new ForbiddenException());

    for (const call of callAll) await expect(call()).rejects.toThrow(ForbiddenException);

    for (const service of [...Object.values(editor), ...Object.values(manager)]) {
      expect(service).not.toHaveBeenCalled();
    }

    expect(access.ensureManagementAccess).toHaveBeenCalledWith('c', request);
  });
});
