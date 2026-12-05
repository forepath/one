import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { CreateBranchDto } from '../dto/create-branch.dto';
import { ResolveConflictDto } from '../dto/resolve-conflict.dto';
import { AgentEntity } from '../entities/agent.entity';
import { AgentsRepository } from '../repositories/agents.repository';

import { AgentFileSystemService } from './agent-file-system.service';
import { AgentGitStateBroadcastService } from './agent-git-state-broadcast.service';
import { AgentsVcsService } from './agents-vcs.service';
import { AgentsService } from './agents.service';
import { DockerService } from './docker.service';
import { WorkspaceChangeNotifierService } from './workspace-change-notifier.service';

describe('AgentsVcsService', () => {
  let service: AgentsVcsService;
  let agentsService: jest.Mocked<AgentsService>;
  let agentsRepository: jest.Mocked<AgentsRepository>;
  let dockerService: jest.Mocked<DockerService>;
  let agentFileSystemService: jest.Mocked<AgentFileSystemService>;
  const mockAgentId = 'test-agent-uuid';
  const mockContainerId = 'test-container-id';
  /** Match executeGitCommand argv: ['sh', '-c', scriptContaining…] */
  const shGitScriptContaining = (substring: string) => ['sh', '-c', expect.stringContaining(substring)];
  const mockAgentEntity: AgentEntity = {
    id: mockAgentId,
    name: 'Test Agent',
    description: 'Test Description',
    hashedPassword: 'hashed-password',
    containerId: mockContainerId,
    volumePath: '/opt/agents/test-uuid',
    agentType: 'opencode',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockAgentsService = {
    findOne: jest.fn(),
  };
  const mockAgentsRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const mockDockerService = {
    sendCommandToContainer: jest.fn(),
  };
  const mockAgentFileSystemService = {
    readFile: jest.fn(),
  };
  const mockGitStateBroadcast = {
    notifyGitStateMayHaveChanged: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentsVcsService,
        {
          provide: AgentsService,
          useValue: mockAgentsService,
        },
        {
          provide: AgentsRepository,
          useValue: mockAgentsRepository,
        },
        {
          provide: DockerService,
          useValue: mockDockerService,
        },
        {
          provide: AgentFileSystemService,
          useValue: mockAgentFileSystemService,
        },
        {
          provide: AgentGitStateBroadcastService,
          useValue: mockGitStateBroadcast,
        },
        {
          provide: WorkspaceChangeNotifierService,
          useValue: {
            notifyPathChanges: jest.fn(),
            notifyRebuildRequired: jest.fn(),
            notifySystemFileUpdate: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AgentsVcsService>(AgentsVcsService);
    agentsService = module.get(AgentsService);
    agentsRepository = module.get(AgentsRepository);
    dockerService = module.get(DockerService);
    agentFileSystemService = module.get(AgentFileSystemService);

    // Set default environment variables
    process.env.GIT_COMMIT_AUTHOR_NAME = 'Test Author';
    process.env.GIT_COMMIT_AUTHOR_EMAIL = 'test@example.com';
  });

  afterEach(() => {
    jest.clearAllMocks();
    delete process.env.GIT_COMMIT_AUTHOR_NAME;
    delete process.env.GIT_COMMIT_AUTHOR_EMAIL;
  });

  describe('getStatus', () => {
    it('should return git status successfully', async () => {
      const mockStatusOutput = ' M file1.txt\nA  file2.txt\n?? file3.txt';
      const mockBranchOutput = 'main';
      const mockRemoteBranchExists = 'abc123\trefs/heads/main'; // Remote branch exists
      const mockTrackingOutput = '2 1';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce(mockBranchOutput) // current branch: branch --show-current
        .mockResolvedValueOnce(mockRemoteBranchExists) // remote branch exists: ls-remote
        .mockResolvedValueOnce(mockTrackingOutput) // tracking info: rev-list --left-right --count
        .mockResolvedValueOnce(mockStatusOutput); // status: status --porcelain

      const result = await service.getStatus(mockAgentId);

      expect(result).toBeDefined();
      expect(result.currentBranch).toBe('main');
      expect(result.aheadCount).toBe(2);
      expect(result.behindCount).toBe(1);
      expect(result.files).toHaveLength(3);
      expect(result.files[0].path).toBe('file1.txt');
      expect(result.files[0].status).toBe(' M'); // Porcelain format includes leading space for unstaged
      expect(result.files[0].type).toBe('unstaged');
      // The exec layer trims output by default, which would eat the leading space of the first line.
      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('status --porcelain'),
        undefined,
        false,
        { user: 'agenstra', preserveLeadingWhitespace: true },
      );
    });

    it('should unquote C-style porcelain paths and rename destinations', async () => {
      const mockStatusOutput = ' M "src/my file.ts"\nR  "old name.ts" -> "new name.ts"';
      const mockBranchOutput = 'main';
      const mockRemoteBranchExists = 'abc123\trefs/heads/main';
      const mockTrackingOutput = '0 0';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce(mockBranchOutput)
        .mockResolvedValueOnce(mockRemoteBranchExists)
        .mockResolvedValueOnce(mockTrackingOutput)
        .mockResolvedValueOnce(mockStatusOutput)
        .mockResolvedValue('not-binary'); // isBinaryFile probes

      const result = await service.getStatus(mockAgentId);

      expect(result.files.map((f) => f.path)).toEqual(['src/my file.ts', 'new name.ts']);
    });

    it('should handle clean repository', async () => {
      const mockBranchOutput = 'main';
      const mockRemoteBranchExists = 'abc123\trefs/heads/main'; // Remote branch exists
      const mockTrackingOutput = '0 0';
      const mockStatusOutput = '';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce(mockBranchOutput) // current branch
        .mockResolvedValueOnce(mockRemoteBranchExists) // remote branch exists
        .mockResolvedValueOnce(mockTrackingOutput) // tracking info
        .mockResolvedValueOnce(mockStatusOutput); // status

      const result = await service.getStatus(mockAgentId);

      expect(result.isClean).toBe(true);
      expect(result.files).toHaveLength(0);
    });

    it('should resolve branch via branch --show-current for unborn local repos', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('main') // branch --show-current (works unborn)
        .mockResolvedValueOnce('') // ls-remote (no origin)
        .mockResolvedValueOnce('main') // symbolic-ref origin/HEAD fallback
        .mockResolvedValueOnce('0') // rev-list count vs origin/default
        .mockResolvedValueOnce('?? f.txt'); // status porcelain

      const result = await service.getStatus(mockAgentId);

      expect(result.currentBranch).toBe('main');
      expect(result.files).toHaveLength(1);
      expect(result.files[0].path).toBe('f.txt');
    });

    it('should throw NotFoundException if agent has no container', async () => {
      const agentWithoutContainer = { ...mockAgentEntity, containerId: null };

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(agentWithoutContainer as any);

      await expect(service.getStatus(mockAgentId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getBranches', () => {
    it('should return list of branches', async () => {
      const mockCurrentBranch = 'main';
      const mockLocalBranches = `* main
  feature/test`;
      const mockRemoteBranches = `  remotes/origin/main
  remotes/origin/feature/test`;
      const mockCommitOutput = 'abc123|Test commit';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce(mockCurrentBranch) // rev-parse --abbrev-ref HEAD
        .mockResolvedValueOnce(mockLocalBranches) // branch
        .mockResolvedValueOnce(mockRemoteBranches) // branch -r
        .mockResolvedValueOnce(mockCommitOutput) // log for main branch
        .mockResolvedValueOnce('') // ls-remote for main (no remote)
        .mockResolvedValueOnce(mockCommitOutput) // log for feature/test branch
        .mockResolvedValueOnce(''); // ls-remote for feature/test (no remote)

      const result = await service.getBranches(mockAgentId);

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
      expect(result.some((b) => b.name === 'main' && b.isCurrent)).toBe(true);
    });

    it('should filter out branches with invalid characters', async () => {
      const mockCurrentBranch = 'main';
      const mockLocalBranches = `* main
  \`invalid-branch
  feature/test
  branch.with..dots
  branch.ending.
  .branch-starting-with-dot`;
      const mockRemoteBranches = `  remotes/origin/main
  remotes/origin/feature/test`;
      const mockCommitOutput = 'abc123|Test commit';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce(mockCurrentBranch) // rev-parse --abbrev-ref HEAD
        .mockResolvedValueOnce(mockLocalBranches) // branch
        .mockResolvedValueOnce(mockRemoteBranches) // branch -r
        .mockResolvedValueOnce(mockCommitOutput) // log for main branch
        .mockResolvedValueOnce('') // ls-remote for main (no remote)
        .mockResolvedValueOnce(mockCommitOutput) // log for feature/test branch
        .mockResolvedValueOnce(''); // ls-remote for feature/test (no remote)

      const result = await service.getBranches(mockAgentId);

      expect(result).toBeDefined();
      // Should only contain valid branches: main and feature/test
      // Invalid branches (with backticks, double dots, ending with dot, starting with dot) should be filtered out
      expect(result.length).toBe(2);
      expect(result.some((b) => b.name === 'main' && b.isCurrent)).toBe(true);
      expect(result.some((b) => b.name === 'feature/test' && !b.isCurrent)).toBe(true);
      // Invalid branches should be filtered out
      expect(result.some((b) => b.name.startsWith('`'))).toBe(false);
      expect(result.some((b) => b.name.includes('..'))).toBe(false);
      expect(result.some((b) => b.name.endsWith('.'))).toBe(false);
      expect(result.some((b) => b.name.startsWith('.'))).toBe(false);
      // Verify all returned branches are valid
      result.forEach((branch) => {
        expect(branch.name).toMatch(/^[a-zA-Z0-9._\-/]+$/);
        expect(branch.name).not.toMatch(/^\./); // Not starting with dot
        expect(branch.name).not.toMatch(/\.\./); // Not containing double dots
        expect(branch.name).not.toMatch(/\.$/); // Not ending with dot
      });
    });
  });

  describe('getFileDiff', () => {
    it('should return file diff for text file', async () => {
      const filePath = 'test-file.txt';
      const mockOriginalContent = 'Old content\nline 2\nline 3';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      // Mock isBinaryFile check (check-attr returns empty, so not binary)
      dockerService.sendCommandToContainer.mockResolvedValueOnce(''); // check-attr returns empty (not binary)
      // Mock HEAD blob size (cat-file -s)
      dockerService.sendCommandToContainer.mockResolvedValueOnce('25');
      // Mock original content from HEAD (show HEAD:file)
      dockerService.sendCommandToContainer.mockResolvedValueOnce(mockOriginalContent);
      // Mock readFile from agentFileSystemService
      agentFileSystemService.readFile.mockResolvedValue({
        buffer: Buffer.from('New content\nline 2\nline 3', 'utf-8'),
        fileType: 'text',
        contentType: 'text/plain; charset=utf-8',
        size: 24,
      });

      const result = await service.getFileDiff(mockAgentId, filePath);

      expect(result).toBeDefined();
      expect(result.path).toBe(filePath);
      expect(result.isBinary).toBe(false);
      expect(result.encoding).toBe('utf-8');
      expect(result.modifiedContent).toBe(Buffer.from('New content\nline 2\nline 3', 'utf-8').toString('base64'));
      expect(agentFileSystemService.readFile).toHaveBeenCalledWith(mockAgentId, filePath);
    });

    it('should handle binary files', async () => {
      const filePath = 'image.png';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      // Mock isBinaryFile check (check-attr returns "binary: set")
      dockerService.sendCommandToContainer.mockResolvedValueOnce('binary: set'); // check-attr returns binary
      // Mock getFileSize for HEAD (cat-file -s)
      dockerService.sendCommandToContainer.mockResolvedValueOnce('1024'); // original size
      // Mock getFileSize for WORKING (stat -c %s)
      dockerService.sendCommandToContainer.mockResolvedValueOnce('2048'); // modified size

      const result = await service.getFileDiff(mockAgentId, filePath);

      expect(result.isBinary).toBe(true);
      expect(result.encoding).toBe('base64');
      expect(result.originalSize).toBe(1024);
      expect(result.modifiedSize).toBe(2048);
      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        ['stat', '-c', '%s', '--', '/app/image.png'],
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should not stat paths outside the workspace', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValueOnce('binary: set').mockResolvedValueOnce('0');

      const result = await service.getFileDiff(mockAgentId, '../../etc/shadow');

      expect(result.modifiedSize).toBeUndefined();
      expect(dockerService.sendCommandToContainer).not.toHaveBeenCalledWith(
        mockContainerId,
        expect.arrayContaining(['stat']),
        undefined,
        false,
        expect.anything(),
      );
    });

    it('should refuse to load HEAD blobs above the diff limit', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('') // check-attr (not binary)
        .mockResolvedValueOnce(String(50 * 1024 * 1024)); // cat-file -s

      await expect(service.getFileDiff(mockAgentId, 'huge.txt')).rejects.toThrow('File is too large to diff');
      expect(dockerService.sendCommandToContainer).not.toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('show HEAD:'),
        undefined,
        false,
        { user: 'agenstra' },
      );
      expect(agentFileSystemService.readFile).not.toHaveBeenCalled();
    });
  });

  describe('stageFiles', () => {
    it('should stage specific files', async () => {
      const files = ['file1.txt', 'file2.txt'];

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.stageFiles(mockAgentId, files);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining("add -- 'file1.txt' 'file2.txt'"),
        undefined,
        false,
        { user: 'agenstra' },
      );
      expect(mockGitStateBroadcast.notifyGitStateMayHaveChanged).toHaveBeenCalledWith(mockAgentId);
    });

    it('should strip leftover porcelain quotes when staging', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.stageFiles(mockAgentId, ['"src/my file.ts"']);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining("add -- 'src/my file.ts'"),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should stage all files when empty array provided', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.stageFiles(mockAgentId, []);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('add -A'),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });
  });

  describe('unstageFiles', () => {
    it('should unstage specific files', async () => {
      const files = ['file1.txt'];

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.unstageFiles(mockAgentId, files);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining("reset -- 'file1.txt'"),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should unstage all with reset (no HEAD) so unborn repos work', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.unstageFiles(mockAgentId, []);

      const [, cmd] = dockerService.sendCommandToContainer.mock.calls[0];
      const script = Array.isArray(cmd) ? cmd[2] : String(cmd);

      expect(script).toMatch(/reset$/);
      expect(script).not.toContain('reset HEAD');
    });
  });

  describe('commit', () => {
    it('should commit with message and author config', async () => {
      const message = 'Test commit message';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.commit(mockAgentId, message);

      const commitCall = dockerService.sendCommandToContainer.mock.calls.find((call) => {
        const cmd = call[1];

        return Array.isArray(cmd) && typeof cmd[2] === 'string' && cmd[2].includes('commit');
      });

      expect(commitCall).toBeDefined();
      expect(commitCall![0]).toBe(mockContainerId);

      const script = (commitCall![1] as string[])[2];

      expect(script).toContain('commit');
      expect(script).toContain(message);
      expect(commitCall![2]).toBeUndefined();
      expect(commitCall![3]).toBe(false);
      expect(script).toMatch(/user\.name/);
      expect(script).toMatch(/user\.email/);
    });
  });

  describe('push', () => {
    it('should push changes to remote', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('file:///origin.git') // hasOriginRemote
        .mockResolvedValueOnce('main') // rev-parse --abbrev-ref HEAD
        .mockResolvedValueOnce('') // ls-remote (no remote branch)
        .mockResolvedValueOnce(''); // push command

      await service.push(mockAgentId);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining("push -u origin 'main'"),
        undefined,
        true,
        { user: 'agenstra', timeoutMs: 30 * 60 * 1000 },
      );
    });

    it('should force push using --force-with-lease when requested', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('file:///origin.git') // hasOriginRemote
        .mockResolvedValueOnce('main') // rev-parse --abbrev-ref HEAD
        .mockResolvedValueOnce('refs/heads/main') // ls-remote (remote branch exists)
        .mockResolvedValueOnce(''); // push command

      await service.push(mockAgentId, true);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining("push --force-with-lease origin 'main'"),
        undefined,
        true,
        { user: 'agenstra', timeoutMs: 30 * 60 * 1000 },
      );
    });

    it('should no-op when origin remote is missing', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValueOnce(''); // hasOriginRemote empty

      await service.push(mockAgentId);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledTimes(1);
      const scripts = dockerService.sendCommandToContainer.mock.calls.map((c) =>
        Array.isArray(c[1]) ? String(c[1][2] ?? '') : String(c[1]),
      );

      expect(scripts.some((s) => s.includes('push'))).toBe(false);
    });
  });

  describe('pull', () => {
    it('should pull changes from remote', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('main') // rev-parse --abbrev-ref HEAD
        .mockResolvedValueOnce(''); // pull command

      await service.pull(mockAgentId);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('pull'),
        undefined,
        true,
        { user: 'agenstra', timeoutMs: 30 * 60 * 1000 },
      );
    });
  });

  describe('fetch', () => {
    it('should fetch changes from remote', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('file:///origin.git') // hasOriginRemote
        .mockResolvedValueOnce(''); // fetch

      await service.fetch(mockAgentId);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('fetch'),
        undefined,
        true,
        { user: 'agenstra', timeoutMs: 30 * 60 * 1000 },
      );
    });

    it('should no-op when origin remote is missing', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValueOnce('');

      await service.fetch(mockAgentId);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledTimes(1);
    });
  });

  describe('createBranch', () => {
    it('should create branch with conventional prefix', async () => {
      const dto: CreateBranchDto = {
        name: 'new-feature',
        useConventionalPrefix: true,
        conventionalType: 'feat',
      };

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.createBranch(mockAgentId, dto);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining('feat/new-feature'),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should create branch without prefix when disabled', async () => {
      const dto: CreateBranchDto = {
        name: 'custom-branch',
        useConventionalPrefix: false,
      };

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.createBranch(mockAgentId, dto);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining(`checkout -b 'custom-branch' --end-of-options 'HEAD'`),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should quote a valid base branch', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.createBranch(mockAgentId, { name: 'topic', baseBranch: 'origin/main' });

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining(`checkout -b 'topic' --end-of-options 'origin/main'`),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it.each(['main; touch /tmp/pwned', '$(id)', '--orphan', 'a b', 'main`id`'])(
      'should reject unsafe base branch %p without running git',
      async (baseBranch) => {
        agentsService.findOne.mockResolvedValue({} as any);
        agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);

        await expect(service.createBranch(mockAgentId, { name: 'topic', baseBranch })).rejects.toThrow(
          BadRequestException,
        );
        expect(dockerService.sendCommandToContainer).not.toHaveBeenCalled();
      },
    );

    it('should reject a branch name starting with a dash', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);

      await expect(service.createBranch(mockAgentId, { name: '-D' })).rejects.toThrow(BadRequestException);
      expect(dockerService.sendCommandToContainer).not.toHaveBeenCalled();
    });

    it('should not echo raw git stderr to the client', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockRejectedValueOnce(
        new Error('fatal: unable to write /home/agenstra/.secret-path: hook output'),
      );

      await expect(service.createBranch(mockAgentId, { name: 'topic' })).rejects.toThrow(
        new BadRequestException('Failed to create branch'),
      );
    });

    it('should keep user-actionable git errors readable', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockRejectedValueOnce(
        new Error("fatal: a branch named 'topic' already exists"),
      );

      await expect(service.createBranch(mockAgentId, { name: 'topic' })).rejects.toThrow(
        'Failed to create branch: a branch with this name already exists',
      );
    });
  });

  describe('switchBranch', () => {
    it('should switch to branch', async () => {
      const branchName = 'feature/test';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.switchBranch(mockAgentId, branchName);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining(`checkout --end-of-options '${branchName}'`),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });
  });

  describe('deleteBranch', () => {
    it('should delete branch', async () => {
      const branchName = 'feature/old';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('main') // rev-parse --abbrev-ref HEAD (to check if it's current branch)
        .mockResolvedValueOnce(''); // branch -D command

      await service.deleteBranch(mockAgentId, branchName);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining(`branch -D --end-of-options '${branchName}'`),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });
  });

  describe('rebase', () => {
    it('should rebase onto branch', async () => {
      const branchName = 'main';

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockResolvedValue('');

      await service.rebase(mockAgentId, branchName);

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        shGitScriptContaining(`rebase --end-of-options '${branchName}'`),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it.each(['--exec=id', "main' ; id ; '", '-i'])('should reject unsafe ref %p', async (branchName) => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);

      await expect(service.rebase(mockAgentId, branchName)).rejects.toThrow(BadRequestException);
      expect(dockerService.sendCommandToContainer).not.toHaveBeenCalled();
    });

    it('should explain merge conflicts without raw stderr', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer.mockRejectedValueOnce(
        new Error('CONFLICT (content): Merge conflict in src/a.ts\nerror: could not apply abc123'),
      );

      await expect(service.rebase(mockAgentId, 'main')).rejects.toThrow(
        'Failed to rebase: the operation stopped because of merge conflicts. Resolve the conflicts and continue',
      );
    });
  });

  describe('resolveConflict', () => {
    it('should resolve conflict with "yours" strategy', async () => {
      const dto: ResolveConflictDto = {
        path: 'conflict-file.txt',
        strategy: 'yours',
      };

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('') // checkout --theirs
        .mockResolvedValueOnce(''); // add

      await service.resolveConflict(mockAgentId, dto);

      // Check that --theirs was called (first call)
      expect(dockerService.sendCommandToContainer).toHaveBeenNthCalledWith(
        1,
        mockContainerId,
        shGitScriptContaining('--theirs'),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });

    it('should resolve conflict with "mine" strategy', async () => {
      const dto: ResolveConflictDto = {
        path: 'conflict-file.txt',
        strategy: 'mine',
      };

      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('') // checkout --ours
        .mockResolvedValueOnce(''); // add

      await service.resolveConflict(mockAgentId, dto);

      // Check that --ours was called (first call)
      expect(dockerService.sendCommandToContainer).toHaveBeenNthCalledWith(
        1,
        mockContainerId,
        shGitScriptContaining('--ours'),
        undefined,
        false,
        { user: 'agenstra' },
      );
    });
  });

  describe('prepareCleanWorkspace', () => {
    it('should fetch, checkout, reset, and clean when origin exists', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('true') // ensureGitRepository
        .mockResolvedValueOnce('file:///origin.git') // hasOriginRemote
        .mockResolvedValueOnce('') // fetch origin
        .mockResolvedValueOnce('abc123') // origin/main exists
        .mockResolvedValueOnce('') // checkout -B
        .mockResolvedValueOnce('') // reset --hard
        .mockResolvedValueOnce(''); // clean -fd

      await service.prepareCleanWorkspace(mockAgentId, 'main');

      expect(dockerService.sendCommandToContainer).toHaveBeenCalledTimes(7);
      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith(
        mockContainerId,
        expect.any(Array),
        undefined,
        expect.any(Boolean),
        { user: 'agenstra' },
      );
    });

    it('should initialize a local branch without calling fetch when origin is missing', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      dockerService.sendCommandToContainer
        .mockResolvedValueOnce('true') // ensureGitRepository
        .mockResolvedValueOnce('') // hasOriginRemote — no origin
        .mockResolvedValueOnce('') // rev-parse HEAD (unborn)
        .mockResolvedValueOnce('') // checkout -B
        .mockResolvedValueOnce('') // empty commit
        .mockResolvedValueOnce('') // checkout
        .mockResolvedValueOnce('') // reset --hard HEAD
        .mockResolvedValueOnce(''); // clean -fd

      await service.prepareCleanWorkspace(mockAgentId, 'main');

      const scripts = dockerService.sendCommandToContainer.mock.calls.map((c) =>
        Array.isArray(c[1]) ? String(c[1][2] ?? '') : String(c[1]),
      );

      expect(scripts.some((s) => s.includes('fetch origin'))).toBe(false);
      expect(scripts.some((s) => s.includes('reset --hard origin/'))).toBe(false);
      expect(scripts.some((s) => s.includes('reset --hard HEAD'))).toBe(true);
    });

    it('should reject invalid branch names', async () => {
      agentsService.findOne.mockResolvedValue({} as any);
      agentsRepository.findByIdOrThrow.mockResolvedValue(mockAgentEntity);
      await expect(service.prepareCleanWorkspace(mockAgentId, 'bad;branch')).rejects.toThrow();
    });
  });
});
