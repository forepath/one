import { BadRequestException, Logger } from '@nestjs/common';

import { createStoredAgent } from '../testing/agent-hooks.testing';

import { AgentModelsService } from './agent-models.service';

describe('AgentModelsService', () => {
  const models = { 'model-1': 'First Model', 'model-2': 'Second Model' };
  const agents = { getById: jest.fn() };
  const assistant = {
    getType: jest.fn(),
    listModels: jest.fn(),
    getModelsListCommand: jest.fn(),
    toModelsList: jest.fn(),
  };
  const assistants = { getProvider: jest.fn() };
  const commands = { sendCommandToContainer: jest.fn() };
  const service = new AgentModelsService(agents as never, assistants as never, commands as never);
  let logError: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    agents.getById.mockResolvedValue(createStoredAgent());
    assistants.getProvider.mockReturnValue(assistant);
    assistant.getType.mockReturnValue('opencode');
    assistant.listModels.mockRejectedValue(new Error('http unavailable'));
    assistant.getModelsListCommand.mockReturnValue('opencode models');
    assistant.toModelsList.mockReturnValue(models);
    commands.sendCommandToContainer.mockResolvedValue('raw-output');
  });

  afterAll(() => jest.restoreAllMocks());

  it('asks the running assistant', async () => {
    assistant.listModels.mockResolvedValue({ 'opencode/big-pickle': 'Big Pickle' });

    await expect(service.list('agent-1')).resolves.toEqual({ 'opencode/big-pickle': 'Big Pickle' });
    expect(assistant.listModels).toHaveBeenCalledWith('agent-1', 'container-1');
    expect(commands.sendCommandToContainer).not.toHaveBeenCalled();
  });

  it('asks no other assistant than the one of the environment', async () => {
    agents.getById.mockResolvedValue(createStoredAgent({ agentType: 'legacy' }));

    await expect(service.list('agent-1')).resolves.toEqual(models);
    expect(assistant.listModels).not.toHaveBeenCalled();
  });

  it('uses the command when the assistant does not answer', async () => {
    await expect(service.list('agent-1')).resolves.toEqual(models);
    expect(assistants.getProvider).toHaveBeenCalledWith('opencode');
    expect(commands.sendCommandToContainer).toHaveBeenCalledWith('container-1', 'opencode models');
    expect(assistant.toModelsList).toHaveBeenCalledWith('raw-output');
  });

  it('is empty when the output says nothing', async () => {
    assistant.toModelsList.mockReturnValue(undefined);

    await expect(service.list('agent-1')).resolves.toEqual({});
  });

  it('is empty without a container', async () => {
    agents.getById.mockResolvedValue(createStoredAgent({ containerId: undefined }));

    await expect(service.list('agent-1')).resolves.toEqual({});
    expect(commands.sendCommandToContainer).not.toHaveBeenCalled();
  });

  it('refuses an assistant that cannot list models', async () => {
    assistants.getProvider.mockReturnValue({ getType: () => 'opencode' });

    await expect(service.list('agent-1')).rejects.toThrow(BadRequestException);
    expect(commands.sendCommandToContainer).not.toHaveBeenCalled();
  });

  it('is empty when the command fails, which is logged', async () => {
    commands.sendCommandToContainer.mockRejectedValue(new Error('container not running'));

    await expect(service.list('agent-1')).resolves.toEqual({});
    expect(logError).toHaveBeenCalled();
  });
});
