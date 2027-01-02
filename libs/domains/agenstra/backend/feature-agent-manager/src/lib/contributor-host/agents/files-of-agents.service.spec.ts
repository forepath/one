import { Logger } from '@nestjs/common';

import { FilesOfAgentsService } from './files-of-agents.service';

describe('FilesOfAgentsService', () => {
  const agent = { id: 'agent-1' } as never;
  const watchers = { onWorkspaceReady: jest.fn(), stopWatcher: jest.fn(), restartWatcherIfActive: jest.fn() };
  const service = new FilesOfAgentsService(watchers as never);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterAll(() => jest.restoreAllMocks());

  it('watches the folder of a new environment without waiting for it', async () => {
    watchers.onWorkspaceReady.mockReturnValue(new Promise(() => undefined));

    await expect(service.created(agent, '/app')).resolves.toBeUndefined();
    expect(watchers.onWorkspaceReady).toHaveBeenCalledWith('agent-1', '/app');
  });

  it('watches again after a restart and stops before the removal', async () => {
    watchers.stopWatcher.mockResolvedValue(undefined);

    await service.reattach('agent-1');
    await service.beforeRemove(agent);

    expect(watchers.restartWatcherIfActive).toHaveBeenCalledWith('agent-1');
    expect(watchers.stopWatcher).toHaveBeenCalledWith('agent-1');
  });

  it('never ends an action', async () => {
    for (const watcher of Object.values(watchers)) watcher.mockRejectedValue(new Error('exec failed'));

    await expect(service.created(agent, '/app')).resolves.toBeUndefined();
    await expect(service.reattach('agent-1')).resolves.toBeUndefined();
    await expect(service.beforeRemove(agent)).resolves.toBeUndefined();
  });
});
