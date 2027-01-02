import { Logger } from '@nestjs/common';

import { type AgentServices, createAgentServices } from '../testing/agent-services.testing';

describe('WorkerContainersService', () => {
  let services: AgentServices;
  const create = async (change = {}) => {
    await services.creation.create({ name: 'New Agent', ...change });

    return services.containers.createContainer.mock.calls[0][0];
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    services = createAgentServices();
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates the container with everything that assistant and areas need', async () => {
    services.hooks.versionControl.planCreation.mockReturnValue({ getEnvironment: () => ({ GIT_USERNAME: 'user' }) });
    services.assistant.getEnvironmentVariables = jest.fn().mockReturnValue({ PROVIDER: 'value' });

    const container = await create();
    const [{ id, volumePath }] = services.agents.create.mock.calls[0];

    expect(container).toEqual({
      name: `agenstra-worker-${id}`,
      labels: { 'io.agenstra.agent-id': id, 'io.agenstra.worker': '1' },
      image: 'worker:latest',
      env: {
        AGENT_NAME: 'New Agent',
        ASSISTANT_PASSWORD: expect.stringMatching(/^[a-zA-Z0-9]{16}$/),
        GIT_USERNAME: 'user',
        PROVIDER: 'value',
      },
      volumes: [
        { hostPath: volumePath, containerPath: '/app', readOnly: false },
        { hostPath: '/opt/agents', containerPath: '/opt/workspace', readOnly: true },
      ],
      ports: [
        { containerPort: 4096, hostIp: '127.0.0.1' },
        { containerPort: 6080, hostIp: '127.0.0.1' },
      ],
    });
    expect(services.images.ensureImageExists).toHaveBeenCalledWith('worker:latest', expect.any(Function));
    expect(services.networks.ensureNetworkExists).not.toHaveBeenCalled();
  });

  it.each([undefined, ''])('mounts the folder at /app when the assistant names none (%p)', async (basePath) => {
    services.assistant.getBasePath = basePath === undefined ? undefined : jest.fn().mockReturnValue(basePath);

    expect((await create()).volumes[0].containerPath).toBe('/app');
  });

  it('mounts the folder where the assistant wants it', async () => {
    services.assistant.getBasePath = jest.fn().mockReturnValue('/custom');

    expect((await create()).volumes[0].containerPath).toBe('/custom');
  });

  it('lets assistants replace variables of other areas, but nobody those of the guard', async () => {
    services.hooks.versionControl.planCreation.mockReturnValue({ getEnvironment: () => ({ A: 'git', B: 'git' }) });
    services.assistant.getEnvironmentVariables = jest
      .fn()
      .mockReturnValue({ B: 'assistant', HTTPS_PROXY: 'assistant' });
    services.hooks.egress.prepareContainer.mockResolvedValue({ environment: { HTTPS_PROXY: 'guard' } });

    expect((await create()).env).toMatchObject({ A: 'git', B: 'assistant', HTTPS_PROXY: 'guard' });
  });

  it('publishes nothing in the network of the agent manager', async () => {
    services = createAgentServices({ network: 'agents' });

    const container = await create();

    expect(services.networks.ensureNetworkExists).toHaveBeenCalledWith('agents');
    expect(container.network).toBe('agents');
    expect(container).not.toHaveProperty('ports');
  });

  describe('behind a guard', () => {
    const undo = jest.fn();

    beforeEach(() => {
      undo.mockReset().mockResolvedValue(undefined);
      services.hooks.egress.prepareContainer.mockResolvedValue({
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
        undo,
      });
    });

    it('uses the network of the guard, which runs first', async () => {
      const container = await create();

      expect(container).toMatchObject({ sharedNetworkContainerId: 'guard-1', capDrop: ['NET_ADMIN', 'NET_RAW'] });
      expect(container).not.toHaveProperty('network');
      expect(container).not.toHaveProperty('ports');
      expect(services.hooks.egress.prepareContainer.mock.invocationCallOrder[0]).toBeLessThan(
        services.containers.createContainer.mock.invocationCallOrder[0],
      );
    });

    it('removes the guard when the container cannot be created', async () => {
      services.containers.createContainer.mockRejectedValue(new Error('create failed'));

      await expect(create()).rejects.toThrow('create failed');
      expect(undo).toHaveBeenCalledTimes(1);
      expect(services.containers.deleteContainer).not.toHaveBeenCalled();
    });

    it('does not exist without the guard', async () => {
      services.hooks.egress.prepareContainer.mockRejectedValue(new Error('no guard'));

      await expect(create()).rejects.toThrow('no guard');
      expect(services.containers.createContainer).not.toHaveBeenCalled();
    });
  });
});
