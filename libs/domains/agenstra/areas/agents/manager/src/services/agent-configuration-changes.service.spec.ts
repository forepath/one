import type { EnvironmentProgressDto } from '@agenstra/agents-api';
import type {
  AgentPlatformPolicy,
  AgentEnvironmentChangeResult,
} from '@forepath/agenstra/backend/util-contributor-host';

import { createHooks, createLifecycle, type Hooks } from '../testing/agent-hooks.testing';

import { AgentConfigurationChangesService } from './agent-configuration-changes.service';
import { AgentVariablesService } from './agent-variables.service';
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
  let agentsRepository: Record<'findById' | 'update', jest.Mock>;
  let dockerService: Record<string, jest.Mock>;
  let assistants: Record<'waitForHealthy' | 'invalidateConnections', jest.Mock>;
  let hooks: Hooks;
  let guardVariables: Record<string, string>;
  let progressService: EnvironmentProgressService;
  let emitted: EnvironmentProgressDto[];
  let service: AgentConfigurationChangesService;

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
    assistants = { waitForHealthy: jest.fn().mockResolvedValue(undefined), invalidateConnections: jest.fn() };
    hooks = createHooks();
    guardVariables = { HTTPS_PROXY: 'http://127.0.0.1:3128', https_proxy: 'http://127.0.0.1:3128' };
    progressService = new EnvironmentProgressService();
    emitted = [];
    progressService.registerBroadcaster((progress) => emitted.push(progress));
    service = new AgentConfigurationChangesService(
      agentsRepository as never,
      new AgentVariablesService(
        agentsRepository as never,
        dockerService as never,
        dockerService as never,
        dockerService as never,
        {} as never,
        progressService,
      ),
      assistants as never,
      createLifecycle(Object.values(hooks)),
    );
  });

  it('does not report progress when the container env is unchanged', async () => {
    const result = await sync();

    expect(result.ok).toBe(true);
    expect(dockerService.updateContainer).not.toHaveBeenCalled();
    expect(emitted).toEqual([]);
    expect(hooks.chat.configurationApplied).toHaveBeenCalledWith(agent.id, names);
    expect(hooks.chat.configurationApplied).toHaveBeenCalledTimes(1);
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
    expect(hooks.versionControl.restoreCredentials).toHaveBeenCalledWith(agent.id, 'container-2');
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
    expect(hooks.chat.configurationApplied).toHaveBeenCalledWith(agent.id, names);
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
    expect(assistants.invalidateConnections).toHaveBeenCalledWith(agent.id);
    expect(hooks.files.reattach).toHaveBeenCalledWith(agent.id);
    expect(hooks.versionControl.restoreCredentials).not.toHaveBeenCalled();
    expect([...new Set(emitted.map((e) => e.step))]).toEqual([
      'restartingContainer',
      'waitingForHealthy',
      'finalizing',
    ]);
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ status: 'completed', progress: 100 }));
    expect(hooks.chat.configurationApplied).toHaveBeenCalledWith(agent.id, names);
  });

  it('reports failure on the restart step when the in-place restart fails', async () => {
    dockerService.getEnvironmentApplyStrategy.mockResolvedValue('restart');
    dockerService.updateContainer.mockRejectedValueOnce(new Error('restart failed'));

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(false);
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ step: 'restartingContainer', status: 'failed' }));
    expect(hooks.files.reattach).not.toHaveBeenCalled();
    expect(hooks.chat.configurationApplied).not.toHaveBeenCalled();
  });

  it('reports failure when container recreation fails', async () => {
    dockerService.updateContainer.mockRejectedValueOnce(new Error('docker down'));

    const result = await sync({ HTTP_PROXY: 'http://proxy:8080' });

    expect(result.ok).toBe(false);
    expect(emitted.at(-1)).toEqual(
      expect.objectContaining({ status: 'failed', error: 'Failed to apply env secrets: docker down' }),
    );
    expect(progressService.list()).toEqual([]);
    expect(hooks.chat.configurationApplied).not.toHaveBeenCalled();
  });

  it('reports failure when the worker never becomes healthy after recreation', async () => {
    assistants.waitForHealthy.mockRejectedValueOnce(new Error('timeout'));

    await expect(sync({ HTTP_PROXY: 'http://proxy:8080' })).rejects.toThrow('timeout');
    expect(emitted.at(-1)).toEqual(expect.objectContaining({ status: 'failed', step: 'waitingForHealthy' }));
    expect(hooks.chat.configurationApplied).not.toHaveBeenCalled();
  });

  it('does not signal deferred sync for a missing container', async () => {
    agentsRepository.findById.mockResolvedValue({ ...agent, containerId: null });

    expect(await sync()).toEqual(expect.objectContaining({ ok: false, defer: true }));
    expect(hooks.chat.configurationApplied).not.toHaveBeenCalled();
  });

  it('hands the policy to the areas and joins the guard with one new container', async () => {
    const platformPolicy = {
      egress: { mode: 'enforce', allowHosts: [{ value: 'github.com', source: 'global' }] },
      messageFilters: [{ name: 'A', pattern: 'a', action: 'drop', source: 'global' }],
    };

    hooks.egress.applyPolicy.mockResolvedValue({
      environment: guardVariables,
      sharedNetworkContainerId: 'guard-1',
      capDrop: ['NET_ADMIN', 'NET_RAW'],
    });

    const result = await sync({ HTTPS_PROXY: 'http://corp-proxy:8080' }, platformPolicy);

    expect(result.ok).toBe(true);
    expect(result.egressProblem).toBeUndefined();

    for (const { applyPolicy } of [hooks.chat, hooks.egress]) {
      expect(applyPolicy).toHaveBeenCalledWith({
        agent,
        secrets: { HTTPS_PROXY: 'http://corp-proxy:8080' },
        ...platformPolicy,
      });
    }

    // The proxy variables lead to the guard. The proxy of the company is behind it.
    expect(dockerService.updateContainer).toHaveBeenCalledWith('container-1', {
      env: expect.objectContaining(guardVariables),
      sharedNetworkContainerId: 'guard-1',
      capDrop: ['NET_ADMIN', 'NET_RAW'],
    });
    expect(dockerService.updateContainer).toHaveBeenCalledTimes(1);
    expect(dockerService.getEnvironmentApplyStrategy).not.toHaveBeenCalled();
    expect(agentsRepository.update).toHaveBeenCalledWith('agent-1', { containerId: 'container-2' });
  });

  it('tells the areas nothing about a policy that an older controller does not send', async () => {
    await sync();

    expect(hooks.egress.applyPolicy).toHaveBeenCalledWith({ agent, secrets: {} });
  });

  it('applies everything else but reports that the policy is not in force', async () => {
    hooks.egress.applyPolicy.mockResolvedValue({ problem: 'Egress policy not applied: squid configuration rejected' });

    await expect(sync({}, { egress: { mode: 'enforce' } })).resolves.toEqual({
      ok: true,
      containerId: 'container-1',
      egressProblem: 'Egress policy not applied: squid configuration rejected',
    });
  });

  it('changes no container when an area fails', async () => {
    hooks.egress.applyPolicy.mockRejectedValue(new Error('no guard'));

    await expect(sync({ HTTP_PROXY: 'http://proxy:8080' })).rejects.toThrow('no guard');
    expect(dockerService.updateContainer).not.toHaveBeenCalled();
  });

  it('reports an unknown environment', async () => {
    agentsRepository.findById.mockResolvedValue(null);

    await expect(sync()).resolves.toEqual({ ok: false, error: "Agent with ID 'agent-1' not found" });
  });

  it('records the names of the configuration for the graph only after everything was applied', async () => {
    await sync();
    expect(hooks.graphs.configurationApplied).toHaveBeenCalledWith('agent-1', names);

    hooks.graphs.configurationApplied.mockClear();
    dockerService.updateContainer.mockRejectedValueOnce(new Error('docker down'));
    await sync({ HTTP_PROXY: 'http://proxy:8080' });
    expect(hooks.graphs.configurationApplied).not.toHaveBeenCalled();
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
