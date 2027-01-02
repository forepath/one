import type { AgentLifecycleHook, StoredAgent } from '@agenstra/agents-api';
import { Injectable, Logger } from '@nestjs/common';

import { WorkspaceInotifySupervisor } from '../../services/workspace-inotify-supervisor.service';

/**
 * Watches the files of an environment. Without a watcher the console only learns later about changes, so no error in
 * here ends anything. Moves with the area `files`.
 */
@Injectable()
export class FilesOfAgentsService implements AgentLifecycleHook {
  readonly key = 'files';
  private readonly logger = new Logger(FilesOfAgentsService.name);

  constructor(private readonly watchers: WorkspaceInotifySupervisor) {}

  /** Nobody waits for the watcher. */
  async created({ id }: StoredAgent, workspacePath: string): Promise<void> {
    void this.watchers.onWorkspaceReady(id, workspacePath).catch((error: unknown) => {
      this.logger.warn(`Failed to start workspace watcher for agent ${id}: ${(error as Error).message}`);
    });
  }

  async beforeRemove({ id }: StoredAgent): Promise<void> {
    await this.watchers.stopWatcher(id).catch(() => undefined);
  }

  async reattach(agentId: string): Promise<void> {
    try {
      await this.watchers.restartWatcherIfActive(agentId);
    } catch (error) {
      this.logger.warn(`Failed to re-attach workspace watcher for agent ${agentId}: ${(error as Error).message}`);
    }
  }
}
