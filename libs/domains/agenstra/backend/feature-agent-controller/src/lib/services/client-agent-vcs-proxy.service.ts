import {
  CommitDto,
  CreateBranchDto,
  GitBranchDto,
  GitDiffDto,
  GitStatusDto,
  PrepareCleanWorkspaceDto,
  RebaseDto,
  ResolveConflictDto,
  RunVerifierCommandsDto,
  RunVerifierCommandsResponseDto,
  StageFilesDto,
  UnstageFilesDto,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { LONG_CALL_TIMEOUT_MS } from '../constants/agent-manager.constants';
import type { RelativeAgentManagerCall } from '../types/agent-manager-call.types';
import { readRequestTimeout } from '../utils/agent-manager-answers.utils';

import { AgentConsoleStatusService } from './agent-console-status.service';

/**
 * Service for proxying agent VCS requests to client endpoints.
 * Handles authentication (API key or OIDC client credentials token) and forwards VCS requests to the client's agent-manager service.
 */
@Injectable()
export class ClientAgentVcsProxyService {
  private readonly logger = new Logger(ClientAgentVcsProxyService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    @Inject(forwardRef(() => AgentConsoleStatusService))
    private readonly agentConsoleStatusService: AgentConsoleStatusService,
  ) {}

  private emitGitStateChanged(clientId: string, agentId: string): void {
    void this.agentConsoleStatusService.notifyVcsStateChanged(clientId, agentId).catch((error: unknown) => {
      this.logger.warn(
        `Failed to publish status patch after VCS change for ${clientId}/${agentId}: ${(error as Error).message}`,
      );
    });
  }

  private async runGitStateMutation<T>(clientId: string, agentId: string, operation: () => Promise<T>): Promise<T> {
    const result = await operation();

    this.emitGitStateChanged(clientId, agentId);

    return result;
  }

  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
    resource: 'vcs' | 'automation' = 'vcs',
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      {
        ...call,
        path: `/agents/${agentId}/${resource}${url}`,
        timeout: readRequestTimeout(LONG_CALL_TIMEOUT_MS),
      },
      { logger: this.logger, announce: { subject: 'VCS request', agentId } },
    );
  }

  /**
   * Get git status for the agent's repository via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns Git status information
   */
  async getStatus(clientId: string, agentId: string): Promise<GitStatusDto> {
    return await this.makeRequest<GitStatusDto>(clientId, agentId, {
      method: 'GET',
      url: '/status',
    });
  }

  /**
   * List all branches (local and remote) via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @returns Array of branch information
   */
  async getBranches(clientId: string, agentId: string): Promise<GitBranchDto[]> {
    return await this.makeRequest<GitBranchDto[]>(clientId, agentId, {
      method: 'GET',
      url: '/branches',
    });
  }

  /**
   * Get diff for a specific file via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param filePath - The file path relative to repository root
   * @returns File diff information
   */
  async getFileDiff(clientId: string, agentId: string, filePath: string): Promise<GitDiffDto> {
    return await this.makeRequest<GitDiffDto>(clientId, agentId, {
      method: 'GET',
      url: '/diff',
      params: { path: filePath },
    });
  }

  /**
   * Stage files via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param stageFilesDto - Files to stage (empty array stages all)
   */
  async stageFiles(clientId: string, agentId: string, stageFilesDto: StageFilesDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/stage',
        data: stageFilesDto,
      }),
    );
  }

  /**
   * Unstage files via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param unstageFilesDto - Files to unstage (empty array unstages all)
   */
  async unstageFiles(clientId: string, agentId: string, unstageFilesDto: UnstageFilesDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/unstage',
        data: unstageFilesDto,
      }),
    );
  }

  /**
   * Commit staged changes via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param commitDto - Commit message
   */
  async commit(clientId: string, agentId: string, commitDto: CommitDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/commit',
        data: commitDto,
      }),
    );
  }

  /**
   * Push changes to remote via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param pushOptions - Optional push options (e.g., force flag)
   */
  async push(clientId: string, agentId: string, pushOptions: { force?: boolean } = {}): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/push',
        data: pushOptions,
      }),
    );
  }

  /**
   * Pull changes from remote via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   */
  async pull(clientId: string, agentId: string): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/pull',
      }),
    );
  }

  /**
   * Fetch changes from remote via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   */
  async fetch(clientId: string, agentId: string): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/fetch',
      }),
    );
  }

  /**
   * Rebase current branch onto another branch via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param rebaseDto - Branch to rebase onto
   */
  async rebase(clientId: string, agentId: string, rebaseDto: RebaseDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/rebase',
        data: rebaseDto,
      }),
    );
  }

  /**
   * Switch to a different branch via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param branch - Branch name to switch to
   */
  async switchBranch(clientId: string, agentId: string, branch: string): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: `/branches/${encodeURIComponent(branch)}/switch`,
      }),
    );
  }

  /**
   * Create a new branch via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param createBranchDto - Branch creation data
   */
  async createBranch(clientId: string, agentId: string, createBranchDto: CreateBranchDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/branches',
        data: createBranchDto,
      }),
    );
  }

  /**
   * Delete a branch via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param branch - Branch name to delete
   */
  async deleteBranch(clientId: string, agentId: string, branch: string): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'DELETE',
        url: `/branches/${encodeURIComponent(branch)}`,
      }),
    );
  }

  /**
   * Resolve a merge conflict via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param resolveConflictDto - Conflict resolution data
   */
  async resolveConflict(clientId: string, agentId: string, resolveConflictDto: ResolveConflictDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/conflicts/resolve',
        data: resolveConflictDto,
      }),
    );
  }

  /**
   * Fetch, checkout base branch, hard reset to upstream, and clean (proxied to client agent-manager).
   */
  async prepareCleanWorkspace(clientId: string, agentId: string, body: PrepareCleanWorkspaceDto): Promise<void> {
    await this.runGitStateMutation(clientId, agentId, () =>
      this.makeRequest<void>(clientId, agentId, {
        method: 'POST',
        url: '/workspace/prepare-clean',
        data: body,
      }),
    );
  }

  /**
   * Run verifier shell commands in the agent container (proxied).
   */
  async runVerifierCommands(
    clientId: string,
    agentId: string,
    body: RunVerifierCommandsDto,
  ): Promise<RunVerifierCommandsResponseDto> {
    return await this.makeRequest<RunVerifierCommandsResponseDto>(
      clientId,
      agentId,
      {
        method: 'POST',
        url: '/verify-commands',
        data: body,
      },
      'automation',
    );
  }
}
