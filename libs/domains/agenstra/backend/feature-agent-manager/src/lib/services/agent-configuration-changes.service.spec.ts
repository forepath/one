import type {
  AgentPlatformPolicy,
  AgentEnvironmentChangeResult,
} from '@forepath/agenstra/backend/util-contributor-host';

import type { EnvironmentProgressDto } from '../dto/environment-progress.dto';

import { AgentConfigurationChangesService } from './agent-configuration-changes.service';
import { EnvironmentProgressService } from './environment-progress.service';

describe('AgentConfigurationChangesService', () => {
  const agent = {
    id: 'agent-1',
    name: 'Agent One',
    containerId: 'container-1',
    egressGuardContainerId: null as string | null,
  };
  const names = { instructions: ['a.md'], skills: [], mcpServers: [], commands: [], agents: [], plugins: [] };
  const pem = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ\n-----END CERTIFICATE-----\n';
  const graph = { captureImplicitContext: jest.fn().mockResolvedValue(undefined) };
  let agentsRepository: Record<'findById' | 'update', jest.Mock>;
  let dockerService: Record<string, jest.Mock>;
  let assistants: Record<'waitForHealthy', jest.Mock>;
  let runtimeRefresh: Record<'invalidateConnections' | 'reattachWatchers' | 'restoreGitCredentials', jest.Mock>;
  let egress: { applyPolicyForAgent: jest.Mock };
  let messageFilters: { store: jest.Mock };
  let progressService: EnvironmentProgressService;
  let emitted: EnvironmentProgressDto[];
  let service: AgentConfigurationChangesService;
  let configSynced: jest.Mock;

  /** What an assistant does: lets the platform apply its part, then reports how everything has ended. */
  async function sync(
    secrets: Record<string, string> = {},
    platformPolicy?: AgentPlatformPolicy,
    variables: { managedKeys: string[]; values: Record<string, string> } = { managedKeys: [], values: {} },
  ): Promise<AgentEnvironmentChangeResult> {
    const change = service.begin(agent.id);

    try {
      const result = await change.applyEnvironment({ secrets, variables, platformPolicy });

      if (result.ok && !result.egressProblem) change.complete(names);
      else change.fail(result.egressProblem ?? result.error ?? 'failed');

      return result;
    } catch (error) {
      change.fail(error);

      throw error;
    }
  }

  beforeEach(() => {
    agent.egressGuardContainerId = null;
    graph.captureImplicitContext.mockClear();
    agentsRepository = {
      findById: jest.fn().mockResolvedValue(agent),
      update: jest.fn().mockResolvedValue(agent),
    };
    dockerService = {
      getContainerEnvironmentMap: jest.fn().mockResolvedValue({}),
      updateContainer: jest.fn().mockResolvedValue('container-2'),
      sendCommandToContainer: jest.fn().mockResolvedValue(''),
      getContainerHomeDirectory: jest.fn().mockResolvedValue('/home/agenstra'),
      getEnvironmentApplyStrategy: jest.fn().mockResolvedValue('recreate'),
    };
    assistants = { waitForHealthy: jest.fn().mockResolvedValue(undefined) };
    runtimeRefresh = {
      invalidateConnections: jest.fn(),
      reattachWatchers: jest.fn().mockResolvedValue(undefined),
      restoreGitCredentials: jest.fn().mockResolvedValue(true),
    };
    egress = {
      applyPolicyForAgent: jest.fn().mockResolvedValue({
        ok: true,
        applied: true,
        revision: 'rev-1',
        joinGuardId: 'guard-1',
        proxyEnv: {
          HTTP_PROXY: 'http://127.0.0.1:3128',
          HTTPS_PROXY: 'http://127.0.0.1:3128',
          http_proxy: 'http://127.0.0.1:3128',
          https_proxy: 'http://127.0.0.1:3128',
          NO_PROXY: 'localhost,127.0.0.1,::1',
          no_proxy: 'localhost,127.0.0.1,::1',
        },
      }),
    };
    messageFilters = { store: jest.fn().mockResolvedValue([]) };
    progressService = new EnvironmentProgressService();
    emitted = [];
    progressService.registerBroadcaster((progress) => emitted.push(progress));
    service = new AgentConfigurationChangesService(
      agentsRepository as never,
      dockerService as never,
      assistants as never,
      progressService,
      runtimeRefresh as never,
      egress as never,
      messageFilters as never,
      graph as never,
    );
    configSynced = jest.fn();
    service.registerConfigSyncedBroadcaster(configSynced);
  });

  it('does not report progress when the container env is unchanged', async () => {
    const result = await sync();

    expect(result.ok).toBe(true);
    expect(dockerService.updateContainer).not.toHaveBeenCalled();
    expect(emitted).toEqual([]);
    expect(configSynced).toHaveBeenCalledWith(agent.id);
    expect(configSynced).toHaveBeenCalledTimes(1);
  });

  it('reports update progress when secrets require container recreation', async () => {
    agentsRepository.findById
      .mockResolvedValueOnce(agent)
      .mockResolvedValueOnce(agent)
      .mockResolvedValueOnce({ ...agent, containerId: 'container-2' });
    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(true);
    expect(dockerService.updateContainer).toHaveBeenCalled();
    expect([...new Set(emitted.map((e) => e.step))]).toEqual([
      'recreatingContainer',
      'waitingForHealthy',
      'restoringGitCredentials',
      'finalizing',
    ]);
    expect(runtimeRefresh.restoreGitCredentials).toHaveBeenCalledWith(agent.id, 'container-2');
    expect(emitted.at(-1)).toEqual(
      expect.objectContaining({
        agentId: agent.id,
        agentName: agent.name,
        operation: 'update',
        status: 'completed',
        progress: 100,
      }),
    );
    expect(progressService.list()).toEqual([]);
    expect(configSynced).toHaveBeenCalledWith(agent.id);
  });

  it('keeps agent-level variables authoritative over synced environment secrets', async () => {
    agentsRepository.findById.mockResolvedValue({
      ...agent,
      environmentVariableBaseline: JSON.stringify({ HTTP_PROXY: null }),
    });
    dockerService.getContainerEnvironmentMap.mockResolvedValue({ HTTP_PROXY: 'agent-level' });

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(true);
    expect(dockerService.updateContainer).not.toHaveBeenCalled();
    expect(agentsRepository.update).toHaveBeenCalledWith(agent.id, {
      environmentVariableBaseline: JSON.stringify({ HTTP_PROXY: 'http://proxy:8080' }),
    });
  });

  it('restarts the container in place when it uses the mounted environment', async () => {
    dockerService.getEnvironmentApplyStrategy.mockResolvedValue('restart');
    dockerService.updateContainer.mockResolvedValue(agent.containerId);

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(true);
    expect(dockerService.getEnvironmentApplyStrategy).toHaveBeenCalledWith(agent.containerId);
    expect(dockerService.updateContainer).toHaveBeenCalledWith(agent.containerId, {
      env: expect.objectContaining({ HTTP_PROXY: 'http://proxy:8080' }),
    });
    expect(agentsRepository.update).not.toHaveBeenCalled();
    expect(assistants.waitForHealthy).toHaveBeenCalledWith(agent.id, agent.containerId);
    expect(runtimeRefresh.invalidateConnections).toHaveBeenCalledWith(agent.id);
    expect(runtimeRefresh.reattachWatchers).toHaveBeenCalledWith(agent.id);
    expect(runtimeRefresh.restoreGitCredentials).not.toHaveBeenCalled();
    expect([...new Set(emitted.map((e) => e.step))]).toEqual([
      'restartingContainer',
      'waitingForHealthy',
      'finalizing',
    ]);
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ status: 'completed', progress: 100 }));
    expect(configSynced).toHaveBeenCalledWith(agent.id);
  });

  it('reports failure on the restart step when the in-place restart fails', async () => {
    dockerService.getEnvironmentApplyStrategy.mockResolvedValue('restart');
    dockerService.updateContainer.mockRejectedValueOnce(new Error('restart failed'));

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(false);
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ step: 'restartingContainer', status: 'failed' }));
    expect(runtimeRefresh.reattachWatchers).not.toHaveBeenCalled();
    expect(configSynced).not.toHaveBeenCalled();
  });

  it('reports failure when container recreation fails', async () => {
    dockerService.updateContainer.mockRejectedValueOnce(new Error('docker down'));

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(false);
    expect(emitted.at(-1)).toEqual(
      expect.objectContaining({ status: 'failed', error: 'Failed to apply env secrets: docker down' }),
    );
    expect(progressService.list()).toEqual([]);
    expect(configSynced).not.toHaveBeenCalled();
  });

  it('reports failure when the worker never becomes healthy after recreation', async () => {
    assistants.waitForHealthy.mockRejectedValueOnce(new Error('timeout'));

    await expect(sync({ HTTP_PROXY: 'http://proxy:8080' })).rejects.toThrow('timeout');
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ status: 'failed', step: 'waitingForHealthy' }));
    expect(configSynced).not.toHaveBeenCalled();
  });

  it('does not signal deferred sync for a missing container', async () => {
    agentsRepository.findById.mockResolvedValue({ ...agent, containerId: null });

    expect(await sync()).toEqual(expect.objectContaining({ ok: false, defer: true }));
    expect(configSynced).not.toHaveBeenCalled();
  });

  it('stores message filters, applies the egress policy and joins the guard namespace in one recreate', async () => {
    const result = await sync(
      { HTTPS_PROXY: 'http://corp-proxy:8080' },
      {
        egress: { mode: 'enforce', allowHosts: [{ value: 'github.com', source: 'global' }] },
        messageFilters: [{ name: 'A', pattern: 'a', action: 'drop', source: 'global' }],
      },
    );

    expect(result.ok).toBe(true);
    expect(result.egressProblem).toBeUndefined();
    expect(messageFilters.store).toHaveBeenCalledWith('agent-1', [
      { name: 'A', pattern: 'a', action: 'drop', source: 'global' },
    ]);
    expect(egress.applyPolicyForAgent).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ mode: 'enforce', allowHosts: [{ value: 'github.com', source: 'global' }] }),
      { HTTPS_PROXY: 'http://corp-proxy:8080' },
    );
    // Agent proxies point at the guard (the corporate proxy is chained by the guard instead).
    expect(dockerService.updateContainer).toHaveBeenCalledWith('container-1', {
      env: expect.objectContaining({
        HTTPS_PROXY: 'http://127.0.0.1:3128',
        https_proxy: 'http://127.0.0.1:3128',
        no_proxy: 'localhost,127.0.0.1,::1',
      }),
      sharedNetworkContainerId: 'guard-1',
      capDrop: ['NET_ADMIN', 'NET_RAW'],
    });
    expect(agentsRepository.update).toHaveBeenCalledWith('agent-1', { containerId: 'container-2' });
  });

  it('keeps the stored policy when an older controller omits the platform policy', async () => {
    const result = await sync();

    expect(result.ok).toBe(true);
    expect(messageFilters.store).not.toHaveBeenCalled();
    expect(egress.applyPolicyForAgent).not.toHaveBeenCalled();
  });

  it('re-applies the stored egress policy for guarded agents without a new policy', async () => {
    agent.egressGuardContainerId = 'guard-1';
    egress.applyPolicyForAgent.mockResolvedValue({ ok: true, applied: false, revision: 'rev-1', proxyEnv: {} });

    await sync();

    expect(egress.applyPolicyForAgent).toHaveBeenCalledWith('agent-1', undefined, {});
  });

  it('applies everything else but reports egress failures', async () => {
    egress.applyPolicyForAgent.mockResolvedValue({
      ok: false,
      error: 'squid configuration rejected',
      applied: false,
      revision: null,
      proxyEnv: {},
    });

    const result = await sync({}, { egress: { mode: 'enforce' } });

    expect(result).toEqual({
      ok: true,
      containerId: 'container-1',
      egressProblem: 'Egress policy not applied: squid configuration rejected',
    });
  });

  it('reports an unknown environment', async () => {
    agentsRepository.findById.mockResolvedValue(null);

    await expect(sync()).resolves.toEqual({ ok: false, error: "Agent with ID 'agent-1' not found" });
  });

  it('records the names of the configuration for the graph only after everything was applied', async () => {
    await sync();
    expect(graph.captureImplicitContext).toHaveBeenCalledWith('agent-1', names);

    graph.captureImplicitContext.mockClear();
    dockerService.updateContainer.mockRejectedValueOnce(new Error('docker down'));
    await sync({ HTTP_PROXY: 'http://proxy:8080' });
    expect(graph.captureImplicitContext).not.toHaveBeenCalled();
  });

  it('writes the PEM via stdin (never argv) and points NODE_EXTRA_CA_CERTS at the file', async () => {
    await sync({ NODE_EXTRA_CA_CERTS: pem });

    const encoded = Buffer.from(pem, 'utf-8').toString('base64');
    const certWrite = dockerService.sendCommandToContainer.mock.calls.find(
      ([, command]) => Array.isArray(command) && String(command[2]).includes('extra-ca.pem'),
    );

    expect(certWrite).toEqual([
      'container-1',
      ['sh', '-c', "base64 -d > '/home/agenstra/.agenstra/extra-ca.pem'"],
      encoded,
    ]);
    expect(JSON.stringify(dockerService.sendCommandToContainer.mock.calls.map(([, command]) => command))).not.toContain(
      encoded,
    );
    expect(dockerService.updateContainer).toHaveBeenCalledWith('container-1', {
      env: expect.objectContaining({ NODE_EXTRA_CA_CERTS: '/home/agenstra/.agenstra/extra-ca.pem' }),
    });
  });

  it('changes nothing when the certificate cannot be written', async () => {
    dockerService.sendCommandToContainer.mockRejectedValue(new Error('read-only'));

    await expect(sync({ NODE_EXTRA_CA_CERTS: pem })).resolves.toEqual({
      ok: false,
      error: 'Failed to write CA cert: read-only',
    });
    expect(dockerService.updateContainer).not.toHaveBeenCalled();
  });

  it('maps only POSIX env names declared by the assistant onto the container env', async () => {
    const values = { AZURE_RESOURCE_NAME: 'res', 'PATH=/evil:': 'x', MCP_TOKEN: 'tok' };

    await sync({}, undefined, { managedKeys: [...Object.keys(values), '__proto__', 'REMOVED'], values });

    const { env } = dockerService.updateContainer.mock.calls[0][1] as { env: Record<string, string | undefined> };

    expect(env).toMatchObject({ AZURE_RESOURCE_NAME: 'res', MCP_TOKEN: 'tok' });
    expect(Object.keys(env)).toContain('REMOVED');
    expect(env['REMOVED']).toBeUndefined();
    expect(Object.keys(env)).not.toContain('PATH=/evil:');
    expect(Object.getPrototypeOf(env)).toBe(Object.prototype);
  });
});
