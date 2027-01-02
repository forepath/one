import {
  type AgentCreationPart,
  type AgentCreationRequest,
  type AgentLifecycleHook,
  GitRepositorySetupMode,
  type NewAgent,
  type NewAgentContainer,
  resolveGitRepositorySetupMode,
} from '@agenstra/agents-api';
import { AGENT_ASSISTANTS, type AgentAssistantsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { AgentGitCredentialsService } from '../../services/agent-git-credentials.service';
import { DockerService } from '../../services/docker.service';
import { isSameGitRepositoryOrigin, parseGitRepositoryOrigin } from '../../utils/git-repository-url.utils';

const CONTAINER_USER = 'agenstra';
/** Large repositories take long to clone. Other commands use the shorter default. */
const CLONE_TIMEOUT_MS = 60 * 60 * 1000;

interface RepositoryPlan {
  /** Missing for an empty repository. */
  url?: string;
  /** The access data of the workspace may be used for this address. */
  usesWorkspaceCredentials: boolean;
}

/** The repository of an environment. Moves with the area `version-control`. */
@Injectable()
export class VersionControlOfAgentsService implements AgentLifecycleHook {
  readonly key = 'version-control';
  private readonly logger = new Logger(VersionControlOfAgentsService.name);

  constructor(
    private readonly credentials: AgentGitCredentialsService,
    private readonly dockerService: DockerService,
    @Inject(AGENT_ASSISTANTS) private readonly assistants: AgentAssistantsApi,
  ) {}

  planCreation({ request }: NewAgent): AgentCreationPart {
    const mode = resolveGitRepositorySetupMode(request.gitRepositorySetupMode, process.env.GIT_REPOSITORY_SETUP_MODE);
    const isEmpty = mode === GitRepositorySetupMode.EMPTY;
    const plan = isEmpty ? this.planEmpty(request) : this.planClone(request);

    return {
      getEnvironment: () => this.describeEnvironment(plan),
      record: {
        gitRepositoryUrl: isEmpty ? undefined : request.gitRepositoryUrl,
        gitRepositorySetupMode: isEmpty ? mode : request.gitRepositorySetupMode,
      },
      prepareWorkspace: (container) => this.prepareWorkspace(plan, container),
    };
  }

  /** Rotated access data, or files that were lost with the old container. Git in the container reports what is wrong. */
  async restoreCredentials(agentId: string, containerId: string): Promise<void> {
    try {
      const result = await this.credentials.restoreFromContainerEnvironment(containerId);

      if (result !== 'skipped') this.logger.log(`Restored Git ${result} credentials for agent ${agentId}`);
    } catch (error) {
      this.logger.warn(`Failed to restore Git credentials for agent ${agentId}: ${(error as Error).message}`);
    }
  }

  private planEmpty({ gitRepositoryUrl }: AgentCreationRequest): RepositoryPlan {
    if (gitRepositoryUrl?.trim()) {
      throw new BadRequestException('Git repository URL must not be set when git repository setup mode is empty');
    }

    return { usesWorkspaceCredentials: true };
  }

  private planClone({ gitRepositoryUrl }: AgentCreationRequest): RepositoryPlan {
    if (gitRepositoryUrl?.trim() && !parseGitRepositoryOrigin(gitRepositoryUrl)) {
      throw new BadRequestException(
        'Invalid git repository URL. Use https://host/path, ssh://host/path or user@host:path without embedded credentials.',
      );
    }

    const url = gitRepositoryUrl || process.env.GIT_REPOSITORY_URL;

    if (!url) {
      throw new BadRequestException(
        'Git repository URL not configured. Please set GIT_REPOSITORY_URL or provide a gitRepositoryUrl in the createAgentDto.',
      );
    }

    return { url, usesWorkspaceCredentials: this.mayUseWorkspaceCredentials(gitRepositoryUrl) };
  }

  /**
   * Only for the configured repository, or another one with the same scheme, host and port. The access data is never sent
   * to a host that somebody chooses in a request.
   */
  private mayUseWorkspaceCredentials(requestedUrl: string | undefined): boolean {
    const requested = requestedUrl?.trim();
    const configured = process.env.GIT_REPOSITORY_URL?.trim();

    if (!requested) return true;

    return !!configured && (requested === configured || isSameGitRepositoryOrigin(requested, configured));
  }

  private describeEnvironment({ url, usesWorkspaceCredentials }: RepositoryPlan): Record<string, string | undefined> {
    if (!url) return { GIT_REPOSITORY_SETUP_MODE: GitRepositorySetupMode.EMPTY };

    return {
      GIT_REPOSITORY_URL: url,
      GIT_USERNAME: process.env.GIT_USERNAME,
      ...(usesWorkspaceCredentials
        ? {
            GIT_TOKEN: process.env.GIT_TOKEN,
            GIT_PASSWORD: process.env.GIT_PASSWORD,
            GIT_PRIVATE_KEY: process.env.GIT_PRIVATE_KEY,
          }
        : {}),
    };
  }

  private async prepareWorkspace(
    { url, usesWorkspaceCredentials }: RepositoryPlan,
    { containerId, agentType, repositoryPath }: NewAgentContainer,
  ): Promise<void> {
    if (url && usesWorkspaceCredentials) await this.writeCredentials(containerId, url);

    await this.assistants.ensureConfigurationFolder(containerId, agentType);

    if (!url) {
      await this.runGit(containerId, ['init', '--', repositoryPath]);

      return;
    }

    await this.runGit(containerId, ['clone', '--', url, repositoryPath], {
      // Fails instead of asking for a password. People can add access data for this environment later.
      ...(usesWorkspaceCredentials ? {} : { env: ['GIT_TERMINAL_PROMPT=0'] }),
      timeoutMs: CLONE_TIMEOUT_MS,
    });
  }

  private async writeCredentials(containerId: string, url: string): Promise<void> {
    if (this.credentials.isSshRepository(url)) {
      await this.credentials.configureSshAccess(containerId, url, process.env.GIT_PRIVATE_KEY);

      return;
    }

    await this.credentials.writeNetrcFile(containerId, url, {
      username: process.env.GIT_USERNAME,
      token: process.env.GIT_TOKEN || process.env.GIT_PASSWORD,
    });
  }

  private async runGit(
    containerId: string,
    command: string[],
    options: { env?: string[]; timeoutMs?: number } = {},
  ): Promise<void> {
    await this.dockerService.sendCommandToContainer(containerId, ['git', ...command], undefined, true, {
      user: CONTAINER_USER,
      ...options,
    });
  }
}
