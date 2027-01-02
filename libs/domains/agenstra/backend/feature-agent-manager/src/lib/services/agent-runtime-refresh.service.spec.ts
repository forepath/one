import { Test } from '@nestjs/testing';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentGitCredentialsService } from './agent-git-credentials.service';
import { AgentRuntimeRefreshService } from './agent-runtime-refresh.service';
import { WorkspaceInotifySupervisor } from './workspace-inotify-supervisor.service';

describe('AgentRuntimeRefreshService', () => {
  const assistants = { invalidateConnections: jest.fn(), waitForHealthy: jest.fn() };
  const inotifySupervisor = { restartWatcherIfActive: jest.fn() };
  const gitCredentials = { restoreFromContainerEnvironment: jest.fn() };
  let service: AgentRuntimeRefreshService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        AgentRuntimeRefreshService,
        { provide: AgentAssistantsService, useValue: assistants },
        { provide: WorkspaceInotifySupervisor, useValue: inotifySupervisor },
        { provide: AgentGitCredentialsService, useValue: gitCredentials },
      ],
    }).compile();

    service = module.get(AgentRuntimeRefreshService);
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

  it('re-attaches the workspace watcher', async () => {
    inotifySupervisor.restartWatcherIfActive.mockResolvedValue(undefined);

    await service.reattachWatchers('agent-1');

    expect(inotifySupervisor.restartWatcherIfActive).toHaveBeenCalledWith('agent-1');
  });

  it('swallows watcher re-attach failures', async () => {
    inotifySupervisor.restartWatcherIfActive.mockRejectedValue(new Error('exec failed'));

    await expect(service.reattachWatchers('agent-1')).resolves.toBeUndefined();
  });

  it.each(['ssh', 'netrc', 'skipped'])('restores Git credentials from the container env (%s)', async (result) => {
    gitCredentials.restoreFromContainerEnvironment.mockResolvedValue(result);

    await expect(service.restoreGitCredentials('agent-1', 'container-1')).resolves.toBe(true);
    expect(gitCredentials.restoreFromContainerEnvironment).toHaveBeenCalledWith('container-1');
  });

  it('reports Git credential restore failures without throwing', async () => {
    gitCredentials.restoreFromContainerEnvironment.mockRejectedValue(new Error('Invalid SSH private key'));

    await expect(service.restoreGitCredentials('agent-1', 'container-1')).resolves.toBe(false);
  });

  it('works without optional dependencies', async () => {
    const standalone = new AgentRuntimeRefreshService();

    expect(() => standalone.invalidateConnections('agent-1')).not.toThrow();
    await expect(standalone.waitForHealthy('agent-1', 'container-1')).resolves.toBe(true);
    await expect(standalone.reattachWatchers('agent-1')).resolves.toBeUndefined();
    await expect(standalone.restoreGitCredentials('agent-1', 'container-1')).resolves.toBe(true);
  });
});
