import { type EnvironmentProgressDto, GitRepositorySetupMode } from '@agenstra/agents-api';
import { BadRequestException, ConflictException, Logger } from '@nestjs/common';

import { CHAT } from '../testing/agent-hooks.testing';
import { type AgentServices, createAgentServices } from '../testing/agent-services.testing';

const UUID = /^[0-9a-f-]{36}$/;

describe('AgentCreationService', () => {
  let services: AgentServices;
  let emitted: EnvironmentProgressDto[];
  const create = (change = {}) => services.creation.create({ name: 'New Agent', ...change });
  const firstCall = (mock: jest.Mock): number => mock.mock.invocationCallOrder[0];

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    services = createAgentServices();
    emitted = [];
    services.progress.registerBroadcaster((progress) => emitted.push(progress));
  });

  afterEach(() => jest.restoreAllMocks());

  it('stores the environment and answers with its password once', async () => {
    const { password, ...answer } = await create({ description: 'New Description', handoffProfile: ' Tests ' });

    expect(password).toMatch(/^[a-zA-Z0-9]{16}$/);
    expect(services.passwords.hashPassword).toHaveBeenCalledWith(password);
    expect(services.agents.create).toHaveBeenCalledWith({
      id: expect.stringMatching(UUID),
      name: 'New Agent',
      description: 'New Description',
      handoffProfile: 'Tests',
      hashedPassword: 'hashed-password',
      containerId: 'container-1',
      volumePath: expect.stringMatching(/^\/opt\/agents\/[0-9a-f-]{36}$/),
      agentType: 'opencode',
      assistantServerPassword: expect.stringMatching(/^[a-zA-Z0-9]{16}$/),
      environmentVariableBaseline: '{}',
      isolationLevel: 'standard',
      isolationSelection: expect.objectContaining({ effectiveSelection: 'standard' }),
    });
    expect(answer).toMatchObject({ name: 'New Agent', chats: [CHAT], primaryChatId: CHAT.id });
    expect(answer).not.toHaveProperty('hashedPassword');
    expect(answer).not.toHaveProperty('assistantServerPassword');
  });

  it('waits for the assistant with the password that the container got', async () => {
    await create();

    const [{ env }] = services.containers.createContainer.mock.calls[0];

    expect(services.agentAssistants.waitForHealthy).toHaveBeenCalledWith(expect.stringMatching(UUID), 'container-1', {
      password: env['ASSISTANT_PASSWORD'],
    });
  });

  it('asks for the assistant of the request', async () => {
    await create({ agentType: 'other' });

    expect(services.assistants.getProvider).toHaveBeenCalledWith('other');
    expect(services.agents.create).toHaveBeenCalledWith(expect.objectContaining({ agentType: 'other' }));
  });

  it('refuses a name that exists, without any progress', async () => {
    services.agents.findByName.mockResolvedValue({ id: 'other' });

    await expect(create()).rejects.toThrow(new BadRequestException("Agent with name 'New Agent' already exists"));
    expect(emitted).toEqual([]);
    expect(services.containers.createContainer).not.toHaveBeenCalled();
  });

  it('creates nothing when an area refuses the request', async () => {
    services.hooks.versionControl.planCreation.mockImplementation(() => {
      throw new BadRequestException('Invalid git repository URL');
    });

    await expect(create()).rejects.toThrow('Invalid git repository URL');
    expect(services.hooks.egress.prepareContainer).not.toHaveBeenCalled();
    expect(services.containers.createContainer).not.toHaveBeenCalled();
  });

  it('stores the columns of other areas', async () => {
    services.hooks.versionControl.planCreation.mockReturnValue({
      record: { gitRepositoryUrl: 'https://example.com/a.git', gitRepositorySetupMode: GitRepositorySetupMode.CLONE },
    });
    services.hooks.egress.prepareContainer.mockResolvedValue({ getRecord: () => ({ egressStatus: 'inactive' }) });

    const { git } = await create();

    expect(services.agents.create).toHaveBeenCalledWith(
      expect.objectContaining({ gitRepositoryUrl: 'https://example.com/a.git', egressStatus: 'inactive' }),
    );
    expect(git).toEqual({ repositoryUrl: 'https://example.com/a.git', setupMode: 'clone' });
  });

  it.each([
    ['/app', undefined, '/app'],
    ['/app', '/workspace', '/app/workspace'],
    ['/custom', '/repository', '/custom/repository'],
    [undefined, undefined, '/app'],
  ])('fills the folder of the assistant (%s and %s)', async (basePath, repositoryPath, expected) => {
    const prepareWorkspace = jest.fn().mockResolvedValue(undefined);

    services.hooks.versionControl.planCreation.mockReturnValue({ prepareWorkspace });
    services.assistant.getBasePath = jest.fn().mockReturnValue(basePath);
    services.assistant.getRepositoryPath = jest.fn().mockReturnValue(repositoryPath);

    await create();

    expect(prepareWorkspace).toHaveBeenCalledWith({
      containerId: 'container-1',
      agentType: 'opencode',
      repositoryPath: expected,
    });
    expect(services.hooks.files.created).toHaveBeenCalledWith(expect.anything(), basePath ?? '/app');
  });

  describe('progress', () => {
    it('reports all steps, also how much of the image is there', async () => {
      services.images.ensureImageExists.mockImplementation(async (_image, onProgress) => onProgress(0.5));

      await create();

      expect([...new Set(emitted.map(({ step }) => step))]).toEqual([
        'preparing',
        'pullingImage',
        'creatingContainer',
        'preparingRepository',
        'persisting',
        'waitingForHealthy',
        'finalizing',
      ]);
      expect(emitted.some(({ step, progress }) => step === 'pullingImage' && progress > 5)).toBe(true);
      expect(emitted.every(({ operation, agentName }) => operation === 'create' && agentName === 'New Agent')).toBe(
        true,
      );
      expect(emitted.find(({ step }) => step === 'waitingForHealthy')?.agentId).toMatch(UUID);
      expect(emitted.at(-1)).toMatchObject({ status: 'completed', progress: 100 });
      expect(services.progress.list()).toEqual([]);
    });

    it('reports a failure', async () => {
      services.agentAssistants.waitForHealthy.mockRejectedValue(new Error('unhealthy'));

      await expect(create()).rejects.toThrow('unhealthy');
      expect(emitted.at(-1)).toMatchObject({ status: 'failed', error: 'unhealthy' });
      expect(services.progress.list()).toEqual([]);
    });
  });

  describe('when something fails', () => {
    const undo = jest.fn();

    beforeEach(() => {
      undo.mockReset().mockResolvedValue(undefined);
      services.hooks.egress.prepareContainer.mockResolvedValue({ undo });
    });

    it('has no container when a hook before it fails', async () => {
      services.hooks.egress.prepareContainer.mockRejectedValue(new Error('no guard'));

      await expect(create()).rejects.toThrow('no guard');
      expect(services.containers.createContainer).not.toHaveBeenCalled();
      expect(services.agents.create).not.toHaveBeenCalled();
    });

    it('removes the container when its folder cannot be filled', async () => {
      services.hooks.versionControl.planCreation.mockReturnValue({
        prepareWorkspace: jest.fn().mockRejectedValue(new Error('Git clone failed')),
      });

      await expect(create()).rejects.toThrow(new BadRequestException('Git clone failed'));
      expect(services.containers.deleteContainer).toHaveBeenCalledWith('container-1');
      expect(undo).toHaveBeenCalledTimes(1);
      expect(services.agents.create).not.toHaveBeenCalled();
      expect(services.agents.delete).not.toHaveBeenCalled();
    });

    it('removes the container when the environment cannot be stored', async () => {
      services.agents.create.mockRejectedValue(new Error('Database error'));

      await expect(create()).rejects.toThrow('Database error');
      expect(services.containers.deleteContainer).toHaveBeenCalledWith('container-1');
      expect(undo).toHaveBeenCalledTimes(1);
      expect(services.agents.delete).not.toHaveBeenCalled();
    });

    it('removes container, preparations and environment in this order when the assistant is not ready', async () => {
      services.agentAssistants.waitForHealthy.mockRejectedValue(new Error('unhealthy'));

      await expect(create()).rejects.toThrow('unhealthy');
      expect(firstCall(services.containers.deleteContainer)).toBeLessThan(firstCall(undo));
      expect(firstCall(undo)).toBeLessThan(firstCall(services.agents.delete));
      expect(services.agents.delete).toHaveBeenCalledWith(expect.stringMatching(UUID));
    });

    it('removes everything when another area cannot follow', async () => {
      services.hooks.chat.created.mockRejectedValue(new Error('no chat'));

      await expect(create()).rejects.toThrow('no chat');
      expect(services.containers.deleteContainer).toHaveBeenCalled();
      expect(services.agents.delete).toHaveBeenCalled();
      // The container has worked
      expect(services.host.recordRuntimeFailure).not.toHaveBeenCalled();
    });

    it('still reports the reason when the clean-up fails', async () => {
      services.agentAssistants.waitForHealthy.mockRejectedValue(new Error('unhealthy'));
      services.containers.deleteContainer.mockRejectedValue(new Error('Cleanup failed'));
      services.agents.delete.mockRejectedValue(new Error('db down'));

      await expect(create()).rejects.toThrow('unhealthy');
      expect(undo).toHaveBeenCalledTimes(1);
      expect(services.agents.delete).toHaveBeenCalled();
    });

    it('keeps an answer that is meant for people', async () => {
      services.agentAssistants.waitForHealthy.mockRejectedValue(new ConflictException('busy'));

      await expect(create()).rejects.toThrow(new ConflictException('busy'));
    });

    it('says so when there is no reason', async () => {
      services.agents.create.mockRejectedValue(new Error(''));

      await expect(create()).rejects.toThrow('Unknown agent creation error');
    });
  });
});
