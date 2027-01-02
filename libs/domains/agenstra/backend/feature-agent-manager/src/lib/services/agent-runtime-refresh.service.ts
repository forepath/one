import { Injectable, Logger, Optional } from '@nestjs/common';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentGitCredentialsService } from './agent-git-credentials.service';
import { WorkspaceInotifySupervisor } from './workspace-inotify-supervisor.service';

/**
 * Resets manager-side runtime state bound to an agent container after the container was restarted
 * or recreated (e.g. to apply environment changes): cached connections of the assistant, its
 * event stream and the workspace inotify exec do not survive the container's processes, and the Git
 * credential files (`~/.ssh`, `~/.netrc`) must reflect the current environment.
 */
@Injectable()
export class AgentRuntimeRefreshService {
  private readonly logger = new Logger(AgentRuntimeRefreshService.name);

  constructor(
    @Optional() private readonly assistants?: AgentAssistantsService,
    @Optional() private readonly workspaceInotifySupervisor?: WorkspaceInotifySupervisor,
    @Optional() private readonly gitCredentials?: AgentGitCredentialsService,
  ) {}

  /** Drop cached connections so the next request targets the restarted processes. */
  invalidateConnections(agentId: string): void {
    this.assistants?.invalidateConnections(agentId);
  }

  /**
   * Wait until the assistant in the restarted container is healthy.
   * @returns `true` when healthy; `false` when the check failed (logged as warning)
   */
  async waitForHealthy(agentId: string, containerId: string): Promise<boolean> {
    if (!this.assistants) {
      return true;
    }

    try {
      await this.assistants.waitForHealthy(agentId, containerId);

      return true;
    } catch (error: unknown) {
      this.logger.warn(
        `Health check of the assistant failed after environment update for agent ${agentId}: ${(error as Error).message}`,
      );

      return false;
    }
  }

  /** Re-attach long-lived execs (workspace watcher) after the container came back. */
  async reattachWatchers(agentId: string): Promise<void> {
    try {
      await this.workspaceInotifySupervisor?.restartWatcherIfActive(agentId);
    } catch (error: unknown) {
      this.logger.warn(`Failed to re-attach workspace watcher for agent ${agentId}: ${(error as Error).message}`);
    }
  }

  /**
   * Re-provision the Git credential files from the container environment (rotated SSH key / token,
   * or files dropped by a container recreate).
   * @returns `true` when restored or nothing to restore; `false` when it failed (logged as warning)
   */
  async restoreGitCredentials(agentId: string, containerId: string): Promise<boolean> {
    if (!this.gitCredentials) {
      return true;
    }

    try {
      const result = await this.gitCredentials.restoreFromContainerEnvironment(containerId);

      if (result !== 'skipped') {
        this.logger.log(`Restored Git ${result} credentials for agent ${agentId}`);
      }

      return true;
    } catch (error: unknown) {
      this.logger.warn(`Failed to restore Git credentials for agent ${agentId}: ${(error as Error).message}`);

      return false;
    }
  }
}
