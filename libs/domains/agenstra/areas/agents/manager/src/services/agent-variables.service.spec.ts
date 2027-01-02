import { createStoredAgent } from '../testing/agent-hooks.testing';
import type { ConfigurationRun, ContainerVariables } from '../types/agent-environment.types';

import { AgentVariablesService } from './agent-variables.service';
import { EnvironmentProgressService } from './environment-progress.service';

describe('AgentVariablesService', () => {
  const agents = { findById: jest.fn(), update: jest.fn() };
  const containers = {
    getContainerEnvironmentMap: jest.fn(),
    getEnvironmentApplyStrategy: jest.fn(),
    updateContainer: jest.fn(),
  };
  const commands = { sendCommandToContainer: jest.fn() };
  const addresses = { getContainerHomeDirectory: jest.fn() };
  const service = new AgentVariablesService(
    agents as never,
    containers as never,
    commands as never,
    addresses as never,
    {} as never,
    new EnvironmentProgressService(),
  );
  let run: ConfigurationRun;
  const apply = (secrets: Record<string, string>, policy: ContainerVariables['policy'] = {}) =>
    service.apply(run, 'container-1', { secrets, variables: { managedKeys: [], values: {} }, policy });

  beforeEach(() => {
    jest.resetAllMocks();
    run = { agentId: 'agent-1', agentName: 'Test Agent' };
    agents.findById.mockResolvedValue(createStoredAgent());
    containers.getContainerEnvironmentMap.mockResolvedValue({ HTTP_PROXY: 'http://proxy:8080' });
    containers.getEnvironmentApplyStrategy.mockResolvedValue('recreate');
    containers.updateContainer.mockResolvedValue('container-2');
    addresses.getContainerHomeDirectory.mockResolvedValue('/home/agenstra/');
  });

  it('leaves the container alone when it has all variables', async () => {
    await expect(apply({ HTTP_PROXY: 'http://proxy:8080' })).resolves.toEqual({
      ok: true,
      containerId: 'container-1',
      change: 'none',
    });
    expect(containers.updateContainer).not.toHaveBeenCalled();
    expect(run.progress).toBeUndefined();
  });

  it('replaces the container and stores the new one', async () => {
    await expect(apply({ HTTP_PROXY: 'http://new:8080' })).resolves.toEqual({
      ok: true,
      containerId: 'container-2',
      change: 'replaced',
    });
    expect(agents.update).toHaveBeenCalledWith('agent-1', { containerId: 'container-2' });
  });

  it('only restarts it when that is enough', async () => {
    containers.getEnvironmentApplyStrategy.mockResolvedValue('restart');
    containers.updateContainer.mockResolvedValue('container-1');

    await expect(apply({})).resolves.toMatchObject({ change: 'restarted' });
    expect(agents.update).not.toHaveBeenCalled();
  });

  it('keeps the isolation level of the environment', async () => {
    agents.findById.mockResolvedValue(createStoredAgent({ isolationLevel: 'sandboxed' }));

    await apply({});

    expect(containers.updateContainer).toHaveBeenCalledWith(
      'container-1',
      expect.objectContaining({ runtime: 'runsc-systrap' }),
    );
  });

  it('always replaces the container when it joins a guard', async () => {
    await apply({ HTTP_PROXY: 'http://proxy:8080' }, { sharedNetworkContainerId: 'guard-1', capDrop: ['NET_RAW'] });

    expect(containers.getEnvironmentApplyStrategy).not.toHaveBeenCalled();
    expect(containers.updateContainer).toHaveBeenCalledWith(
      'container-1',
      expect.objectContaining({ sharedNetworkContainerId: 'guard-1', capDrop: ['NET_RAW'] }),
    );
  });

  it('reports what the container says', async () => {
    containers.updateContainer.mockRejectedValue(new Error('docker down'));

    await expect(apply({})).resolves.toEqual({ ok: false, error: 'Failed to apply env secrets: docker down' });
  });
});
