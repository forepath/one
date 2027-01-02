import { Logger, NotFoundException } from '@nestjs/common';

import { createHooks, createLifecycle, createStoredAgent, type Hooks } from '../testing/agent-hooks.testing';

import { AgentContainersService } from './agent-containers.service';

describe('AgentContainersService', () => {
  const agents = { getById: jest.fn(), delete: jest.fn() };
  const containers = {
    startContainer: jest.fn(),
    stopContainer: jest.fn(),
    restartContainer: jest.fn(),
    deleteContainer: jest.fn(),
  };
  const agentAssistants = { waitForHealthy: jest.fn() };
  const details = { describe: jest.fn() };
  const agent = createStoredAgent();
  let hooks: Hooks;
  let service: AgentContainersService;
  const firstCall = (mock: jest.Mock): number => mock.mock.invocationCallOrder[0];

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    agents.getById.mockResolvedValue(agent);
    details.describe.mockImplementation(async ({ id }) => ({ id }));
    containers.deleteContainer.mockResolvedValue(undefined);
    hooks = createHooks();
    service = new AgentContainersService(
      agents as never,
      createLifecycle(Object.values(hooks)),
      containers as never,
      agentAssistants as never,
      details as never,
    );
  });

  afterAll(() => jest.restoreAllMocks());

  describe.each([
    ['start', 'beforeStart', 'startContainer'],
    ['restart', 'beforeRestart', 'restartContainer'],
  ] as const)('%s', (action, step, change) => {
    it('has the guard running before the container, and waits for the assistant', async () => {
      await expect(service[action]('agent-1')).resolves.toEqual({ id: 'agent-1' });

      expect(containers[change]).toHaveBeenCalledWith('container-1');
      expect(firstCall(hooks.egress[step])).toBeLessThan(firstCall(containers[change]));
      expect(firstCall(containers[change])).toBeLessThan(firstCall(agentAssistants.waitForHealthy));
      expect(agentAssistants.waitForHealthy).toHaveBeenCalledWith('agent-1', 'container-1');
    });

    it('leaves the container alone when the guard does not run', async () => {
      hooks.egress[step].mockRejectedValue(new Error('no guard'));

      await expect(service[action]('agent-1')).rejects.toThrow('no guard');
      expect(containers[change]).not.toHaveBeenCalled();
    });

    it('fails with the container', async () => {
      containers[change].mockRejectedValue(new Error('Docker failed'));

      await expect(service[action]('agent-1')).rejects.toThrow('Docker failed');
      expect(agentAssistants.waitForHealthy).not.toHaveBeenCalled();
    });

    it('works with an assistant that is not ready in time', async () => {
      agentAssistants.waitForHealthy.mockRejectedValue(new Error('timeout'));

      await expect(service[action]('agent-1')).resolves.toEqual({ id: 'agent-1' });
    });

    it('does nothing without a container', async () => {
      agents.getById.mockResolvedValue(createStoredAgent({ containerId: undefined }));

      await expect(service[action]('agent-1')).resolves.toEqual({ id: 'agent-1' });
      expect(hooks.egress[step]).not.toHaveBeenCalled();
      expect(containers[change]).not.toHaveBeenCalled();
    });
  });

  it.each(['start', 'stop', 'restart', 'remove'] as const)('cannot %s what does not exist', async (action) => {
    agents.getById.mockRejectedValue(new NotFoundException());

    await expect(service[action]('unknown')).rejects.toThrow(NotFoundException);
    expect(Object.values(containers).every((mock) => mock.mock.calls.length === 0)).toBe(true);
  });

  describe('stop', () => {
    it('stops the container before the guard', async () => {
      await expect(service.stop('agent-1')).resolves.toEqual({ id: 'agent-1' });
      expect(containers.stopContainer).toHaveBeenCalledWith('container-1');
      expect(firstCall(containers.stopContainer)).toBeLessThan(firstCall(hooks.egress.afterStop));
    });

    it('keeps the guard when the container still runs', async () => {
      containers.stopContainer.mockRejectedValue(new Error('Docker stop failed'));

      await expect(service.stop('agent-1')).rejects.toThrow('Docker stop failed');
      expect(hooks.egress.afterStop).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('removes watcher, container, guard and environment in this order', async () => {
      await service.remove('agent-1');

      const order = [
        hooks.files.beforeRemove,
        containers.deleteContainer,
        hooks.egress.containerRemoved,
        agents.delete,
      ].map(firstCall);

      expect(order).toEqual([...order].sort((one, other) => one - other));
      expect(containers.deleteContainer).toHaveBeenCalledWith('container-1');
      expect(agents.delete).toHaveBeenCalledWith('agent-1');
    });

    it('also works when the container cannot be removed', async () => {
      containers.deleteContainer.mockRejectedValue(new Error('busy'));

      await service.remove('agent-1');

      expect(hooks.egress.containerRemoved).toHaveBeenCalledWith(agent);
      expect(agents.delete).toHaveBeenCalledWith('agent-1');
    });

    it.each([undefined, null])('also works without a container (%p)', async (containerId) => {
      agents.getById.mockResolvedValue(createStoredAgent({ containerId: containerId as undefined }));

      await service.remove('agent-1');

      expect(containers.deleteContainer).not.toHaveBeenCalled();
      expect(agents.delete).toHaveBeenCalledWith('agent-1');
    });
  });
});
