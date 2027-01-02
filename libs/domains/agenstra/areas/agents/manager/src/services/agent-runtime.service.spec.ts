import { createHooks, createLifecycle, type Hooks } from '../testing/agent-hooks.testing';

import { AgentRuntimeService } from './agent-runtime.service';

describe('AgentRuntimeService', () => {
  const assistants = { invalidateConnections: jest.fn(), waitForHealthy: jest.fn() };
  let hooks: Hooks;
  let service: AgentRuntimeService;

  beforeEach(() => {
    jest.resetAllMocks();
    hooks = createHooks();
    service = new AgentRuntimeService(assistants as never, createLifecycle(Object.values(hooks)));
  });

  it('lets the assistant drop its connections', () => {
    service.invalidateConnections('agent-1');

    expect(assistants.invalidateConnections).toHaveBeenCalledWith('agent-1');
  });

  it('returns true once the assistant is healthy', async () => {
    assistants.waitForHealthy.mockResolvedValue(undefined);

    await expect(service.waitForHealthy('agent-1', 'container-1')).resolves.toBe(true);
    expect(assistants.waitForHealthy).toHaveBeenCalledWith('agent-1', 'container-1');
  });

  it('returns false instead of throwing when the assistant does not become healthy', async () => {
    assistants.waitForHealthy.mockRejectedValue(new Error('timeout'));

    await expect(service.waitForHealthy('agent-1', 'container-1')).resolves.toBe(false);
  });

  it('tells the areas that files and connections are lost', async () => {
    await service.restoreCredentials('agent-1', 'container-2');
    await service.reattach('agent-1');

    expect(hooks.versionControl.restoreCredentials).toHaveBeenCalledWith('agent-1', 'container-2');
    expect(hooks.files.reattach).toHaveBeenCalledWith('agent-1');
  });
});
