import { type AgentCreationRequest, GitRepositorySetupMode } from '@agenstra/agents-api';
import { BadRequestException, Logger } from '@nestjs/common';
import * as sshpk from 'sshpk';

import { AgentGitCredentialsService } from '../../services/agent-git-credentials.service';

import { VersionControlOfAgentsService } from './version-control-of-agents.service';

const USER = { user: 'agenstra' };
const CLONE_TIMEOUT = { timeoutMs: 60 * 60 * 1000 };
const WORKSPACE_REPOSITORY = 'https://github.com/user/repo.git';
const container = { containerId: 'container-1', agentType: 'opencode', repositoryPath: '/app' };

describe('VersionControlOfAgentsService', () => {
  const docker = { sendCommandToContainer: jest.fn(), getContainerHomeDirectory: jest.fn() };
  const assistants = { ensureConfigurationFolder: jest.fn() };
  const credentials = new AgentGitCredentialsService(docker as never);
  const service = new VersionControlOfAgentsService(credentials, docker as never, assistants as never);
  const variables = { ...process.env };
  const plan = (request: Partial<AgentCreationRequest> = {}) =>
    service.planCreation({ id: 'agent-1', request: { name: 'New', ...request } });
  const prepare = async (request?: Partial<AgentCreationRequest>) => await plan(request).prepareWorkspace?.(container);
  const commands = (): unknown[] => docker.sendCommandToContainer.mock.calls.map(([, command]) => command);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    docker.getContainerHomeDirectory.mockResolvedValue('/home/agenstra');

    for (const name of ['GIT_PASSWORD', 'GIT_PRIVATE_KEY', 'GIT_REPOSITORY_SETUP_MODE']) delete process.env[name];

    process.env.GIT_USERNAME = 'testuser';
    process.env.GIT_TOKEN = 'test-token-123';
    process.env.GIT_REPOSITORY_URL = WORKSPACE_REPOSITORY;
  });

  afterAll(() => {
    process.env = variables;
    jest.restoreAllMocks();
  });

  it('clones the repository of the workspace with its access data', async () => {
    process.env.GIT_PASSWORD = 'test-password';

    const part = plan();

    expect(part.getEnvironment?.()).toEqual({
      GIT_REPOSITORY_URL: WORKSPACE_REPOSITORY,
      GIT_USERNAME: 'testuser',
      GIT_TOKEN: 'test-token-123',
      GIT_PASSWORD: 'test-password',
      GIT_PRIVATE_KEY: undefined,
    });
    expect(part.record).toEqual({ gitRepositoryUrl: undefined, gitRepositorySetupMode: undefined });

    await part.prepareWorkspace?.(container);

    const [[, , netrc]] = docker.sendCommandToContainer.mock.calls;

    expect(Buffer.from(netrc, 'base64').toString()).toBe(
      'machine github.com\n  login testuser\n  password test-token-123\n',
    );
    expect(docker.sendCommandToContainer.mock.calls).toEqual([
      ['container-1', `sh -c "base64 -d > '/home/agenstra/.netrc'"`, netrc, true, USER],
      ['container-1', "chmod 600 '/home/agenstra/.netrc'", undefined, true, USER],
      [
        'container-1',
        ['git', 'clone', '--', WORKSPACE_REPOSITORY, '/app'],
        undefined,
        true,
        { ...USER, ...CLONE_TIMEOUT },
      ],
    ]);
    // Between the access data and the clone
    expect(assistants.ensureConfigurationFolder).toHaveBeenCalledWith('container-1', 'opencode');
    expect(assistants.ensureConfigurationFolder.mock.invocationCallOrder[0]).toBeLessThan(
      docker.sendCommandToContainer.mock.invocationCallOrder[2],
    );
  });

  it('uses GIT_PASSWORD without GIT_TOKEN', async () => {
    delete process.env.GIT_TOKEN;
    process.env.GIT_PASSWORD = 'test-password';

    await prepare();

    expect(Buffer.from(docker.sendCommandToContainer.mock.calls[0][2], 'base64').toString()).toContain(
      'password test-password',
    );
  });

  it.each([['GIT_USERNAME'], ['GIT_TOKEN']])('cannot clone without %s', async (name) => {
    delete process.env[name];

    await expect(prepare()).rejects.toThrow(
      new BadRequestException(
        'Git credentials not configured. Please set GIT_USERNAME, GIT_TOKEN (or GIT_PASSWORD), and provide a repositoryUrl in the createNetrcFile.',
      ),
    );
    expect(docker.sendCommandToContainer).not.toHaveBeenCalled();
  });

  it('lets the error of Git through', async () => {
    docker.sendCommandToContainer
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('')
      .mockRejectedValueOnce(new Error('Git clone failed'));

    await expect(prepare()).rejects.toThrow('Git clone failed');
  });

  describe('the access data of the workspace', () => {
    beforeEach(() => {
      process.env.GIT_PASSWORD = 'test-password';
      process.env.GIT_PRIVATE_KEY = 'private-key';
    });

    it('is never sent to another host', async () => {
      const gitRepositoryUrl = 'https://evil.example.com/x/repo.git';
      const part = plan({ gitRepositoryUrl });

      expect(part.getEnvironment?.()).toEqual({ GIT_REPOSITORY_URL: gitRepositoryUrl, GIT_USERNAME: 'testuser' });
      expect(part.record).toMatchObject({ gitRepositoryUrl });

      await part.prepareWorkspace?.(container);

      expect(docker.sendCommandToContainer.mock.calls).toEqual([
        [
          'container-1',
          ['git', 'clone', '--', gitRepositoryUrl, '/app'],
          undefined,
          true,
          { ...USER, env: ['GIT_TERMINAL_PROMPT=0'], ...CLONE_TIMEOUT },
        ],
      ]);
    });

    it('is used for another repository of the same host', async () => {
      const part = plan({ gitRepositoryUrl: 'https://github.com/user/other.git' });

      expect(part.getEnvironment?.()).toMatchObject({ GIT_TOKEN: 'test-token-123', GIT_PRIVATE_KEY: 'private-key' });
      await part.prepareWorkspace?.(container);
      expect(commands()[0]).toBe(`sh -c "base64 -d > '/home/agenstra/.netrc'"`);
    });

    it('is not used when the workspace has no repository', () => {
      delete process.env.GIT_REPOSITORY_URL;

      expect(plan({ gitRepositoryUrl: 'https://github.com/a/b.git' }).getEnvironment?.()).not.toHaveProperty(
        'GIT_TOKEN',
      );
    });
  });

  it.each([
    'http://github.com/user/repo.git',
    'https://user:token@github.com/user/repo.git',
    'https://github.com/user/repo.git\nmachine evil',
    'file:///etc/passwd',
    'ext::sh -c id',
    '--upload-pack=id',
  ])('refuses the address %p before anything is created', (gitRepositoryUrl) => {
    expect(() => plan({ gitRepositoryUrl })).toThrow('Invalid git repository URL');
  });

  it('needs an address', () => {
    delete process.env.GIT_REPOSITORY_URL;

    expect(() => plan()).toThrow(
      new BadRequestException(
        'Git repository URL not configured. Please set GIT_REPOSITORY_URL or provide a gitRepositoryUrl in the createAgentDto.',
      ),
    );
  });

  describe('over SSH', () => {
    beforeEach(() => {
      process.env.GIT_REPOSITORY_URL = 'git@github.com:user/repo.git';
    });

    it('stores the key and the known host before it clones', async () => {
      process.env.GIT_PRIVATE_KEY = sshpk.generatePrivateKey('ed25519').toString('openssh');

      await prepare();

      expect(commands()).toEqual([
        "mkdir -p '/home/agenstra/.ssh'",
        "chmod 700 '/home/agenstra/.ssh'",
        // The key itself is the input, so that no list of processes shows it.
        ['sh', '-c', "base64 -d > '/home/agenstra/.ssh/id_ed25519'"],
        "chmod 600 '/home/agenstra/.ssh/id_ed25519'",
        ['sh', '-c', expect.stringMatching(/ssh-keyscan.*github\.com.*>> '\/home\/agenstra\/\.ssh\/known_hosts'/)],
        "chmod 600 '/home/agenstra/.ssh/known_hosts'",
        ['git', 'clone', '--', 'git@github.com:user/repo.git', '/app'],
      ]);
      expect(docker.sendCommandToContainer.mock.calls.every(([, , , , { user }]) => user === 'agenstra')).toBe(true);
    });

    it.each([undefined, 'invalid-key-content'])('needs a key (%p)', async (key) => {
      if (key) process.env.GIT_PRIVATE_KEY = key;

      await expect(prepare()).rejects.toThrow(
        new BadRequestException('Invalid SSH private key. Ensure it is in PEM or OpenSSH format without a passphrase.'),
      );
    });
  });

  describe('an empty repository', () => {
    const { EMPTY } = GitRepositorySetupMode;

    it('is initialised without any access data', async () => {
      delete process.env.GIT_REPOSITORY_URL;

      const part = plan({ gitRepositorySetupMode: EMPTY });

      expect(part.getEnvironment?.()).toEqual({ GIT_REPOSITORY_SETUP_MODE: 'empty' });
      expect(part.record).toEqual({ gitRepositoryUrl: undefined, gitRepositorySetupMode: 'empty' });

      await part.prepareWorkspace?.(container);

      expect(assistants.ensureConfigurationFolder).toHaveBeenCalledWith('container-1', 'opencode');
      expect(docker.sendCommandToContainer.mock.calls).toEqual([
        ['container-1', ['git', 'init', '--', '/app'], undefined, true, USER],
      ]);
    });

    it('can be the default of the workspace', () => {
      process.env.GIT_REPOSITORY_SETUP_MODE = EMPTY;

      expect(plan().record).toMatchObject({ gitRepositorySetupMode: 'empty' });
    });

    it('cannot have an address', () => {
      expect(() => plan({ gitRepositorySetupMode: EMPTY, gitRepositoryUrl: WORKSPACE_REPOSITORY })).toThrow(
        new BadRequestException('Git repository URL must not be set when git repository setup mode is empty'),
      );
    });
  });

  describe('a replaced container', () => {
    it.each(['ssh', 'netrc', 'skipped'] as const)('gets its access data again (%s)', async (result) => {
      const restore = jest.spyOn(credentials, 'restoreFromContainerEnvironment').mockResolvedValue(result);

      await service.restoreCredentials('agent-1', 'container-2');

      expect(restore).toHaveBeenCalledWith('container-2');
    });

    it('works without it, too', async () => {
      jest.spyOn(credentials, 'restoreFromContainerEnvironment').mockRejectedValue(new Error('Invalid key'));

      await expect(service.restoreCredentials('agent-1', 'container-2')).resolves.toBeUndefined();
    });
  });
});
