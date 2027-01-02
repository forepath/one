import { Logger } from '@nestjs/common';

import { createHooks, createLifecycle, createStoredAgent, type Hooks } from '../testing/agent-hooks.testing';

import { AgentsStartupService } from './agents-startup.service';

describe('AgentsStartupService', () => {
  const agents = { listWithContainers: jest.fn() };
  const containers = {
    removeContainersByImageNameSubstring: jest.fn(),
    renameContainerIfNeeded: jest.fn(),
    restartContainer: jest.fn(),
  };
  let hooks: Hooks;
  let service: AgentsStartupService;

  beforeEach(() => {
    jest.resetAllMocks();

    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }

    agents.listWithContainers.mockResolvedValue([
      createStoredAgent({ id: 'a', containerId: 'worker-a', egressGuardContainerId: 'guard-a' }),
      createStoredAgent({ id: 'b', containerId: 'worker-b' }),
    ]);
    containers.removeContainersByImageNameSubstring.mockResolvedValue(0);
    hooks = createHooks();
    hooks.egress.listSidecars.mockImplementation(({ id, egressGuardContainerId }) =>
      egressGuardContainerId ? [{ containerId: egressGuardContainerId, name: `agenstra-egress-${id}` }] : [],
    );
    service = new AgentsStartupService(agents as never, createLifecycle(Object.values(hooks)), containers as never);
  });

  afterAll(() => jest.restoreAllMocks());

  it('removes containers of earlier releases, renames the others and restarts them', async () => {
    containers.renameContainerIfNeeded
      .mockResolvedValueOnce('renamed')
      .mockResolvedValueOnce('conflict')
      .mockResolvedValueOnce('unchanged');

    await service.onApplicationBootstrap();

    expect(containers.removeContainersByImageNameSubstring).toHaveBeenCalledWith([
      'agenstra-manager-vnc',
      'agenstra-manager-ssh',
    ]);
    expect(containers.renameContainerIfNeeded.mock.calls).toEqual([
      ['worker-a', 'agenstra-worker-a'],
      ['guard-a', 'agenstra-egress-a'],
      ['worker-b', 'agenstra-worker-b'],
    ]);
    expect(containers.restartContainer.mock.calls).toEqual([['worker-a'], ['worker-b']]);
  });

  it('only restarts a container after its guard runs, and goes on with the others', async () => {
    hooks.egress.beforeRestart.mockRejectedValueOnce(new Error('no guard'));

    await service.onApplicationBootstrap();

    expect(containers.restartContainer.mock.calls).toEqual([['worker-b']]);
  });

  it('touches no container when a hook is missing', async () => {
    const { egress: _missing, ...others } = hooks;

    service = new AgentsStartupService(agents as never, createLifecycle(Object.values(others)), containers as never);

    await expect(service.onApplicationBootstrap()).rejects.toThrow('of environments needs: egress');
    expect(containers.removeContainersByImageNameSubstring).not.toHaveBeenCalled();
    expect(containers.restartContainer).not.toHaveBeenCalled();
  });

  it('restarts a container once, also when two environments name it', async () => {
    agents.listWithContainers.mockResolvedValue([
      createStoredAgent({ id: 'a', containerId: 'same' }),
      createStoredAgent({ id: 'b', containerId: 'same' }),
    ]);

    await service.onApplicationBootstrap();

    expect(containers.restartContainer).toHaveBeenCalledTimes(1);
  });

  it('lets the agent manager start whatever fails', async () => {
    containers.removeContainersByImageNameSubstring.mockRejectedValue(new Error('Docker down'));
    containers.renameContainerIfNeeded.mockRejectedValue(new Error('Docker down'));
    containers.restartContainer.mockRejectedValue(new Error('Docker down'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(containers.restartContainer).toHaveBeenCalledTimes(2);

    agents.listWithContainers.mockRejectedValue(new Error('Database down'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
