import {
  CONFIGURATION_NOTICES,
  type ConfigurationNoticesApi,
  ENVIRONMENT_FILES,
  type EnvironmentFilesApi,
  WORKSPACE_ENVIRONMENTS,
  type WorkspaceEnvironment,
  type WorkspaceEnvironmentsApi,
  WORKSPACES,
  type WorkspacesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import { OpencodeLayerFileSyncTargetsRepository } from '../repositories/opencode-layer-file-sync-targets.repository';
import { OpencodeLayerFilesRepository } from '../repositories/opencode-layer-files.repository';
import type { OpencodeLayerOwner } from '../types/opencode-layer-files.types';
import { orderForEmit } from '../utils/opencode-layer-file-entries.utils';
import { isLayerPathAllowedForScope, toEmittedLayerPath } from '../utils/opencode-layer-file-path.utils';

const ENVIRONMENTS_PAGE_SIZE = 100;

/** Brings the files of the layers into the containers, and remembers for each environment whether that worked. */
@Injectable()
export class OpencodeLayerFilesSyncService {
  private readonly logger = new Logger(OpencodeLayerFilesSyncService.name);

  constructor(
    private readonly files: OpencodeLayerFilesRepository,
    private readonly targets: OpencodeLayerFileSyncTargetsRepository,
    @Inject(WORKSPACES) private readonly workspaces: WorkspacesApi,
    @Inject(WORKSPACE_ENVIRONMENTS) private readonly environments: WorkspaceEnvironmentsApi,
    @Inject(ENVIRONMENT_FILES) private readonly environmentFiles: EnvironmentFilesApi,
    @Inject(CONFIGURATION_NOTICES) private readonly notices: ConfigurationNoticesApi,
  ) {}

  /** Everything that an environment gets, for example after a start. */
  async emitAllForAgent(clientId: string, agentId: string): Promise<void> {
    await this.emitToAgent(await this.files.listForClient(clientId), clientId, agentId);
  }

  async resetFailedAndEmitAllForAgent(clientId: string, agentId: string): Promise<void> {
    await this.targets.resetFailed(agentId);
    await this.emitAllForAgent(clientId, agentId);
  }

  /** One changed file, to all environments that get it. */
  async emitToAllAgents(file: OpencodeLayerFileEntity): Promise<void> {
    for (const clientId of await this.listClientIds({ scope: file.scope, clientId: file.clientId ?? null })) {
      const agents = await this.findAgents(clientId, 'layer file fan-out');

      for (const agent of agents ?? []) {
        await this.emitToAgent([file], clientId, agent.id);
      }
    }
  }

  async emitToAgent(files: readonly OpencodeLayerFileEntity[], clientId: string, agentId: string): Promise<void> {
    for (const file of orderForEmit(files)) {
      await this.markOutdated(file, clientId, agentId);
      await this.emitFile(file, clientId, agentId);
    }
  }

  async listPendingTargetIds(max: number): Promise<string[]> {
    return await this.targets.listPendingIds(max);
  }

  async syncTargetById(targetId: string): Promise<void> {
    const target = await this.targets.findWithFile(targetId);

    if (target?.file) {
      await this.emitFile(target.file, target.clientId, target.agentId);
    }
  }

  /** Workspaces whose environments get a layer. */
  async listClientIds(owner: OpencodeLayerOwner): Promise<string[]> {
    if (owner.scope === 'global') {
      return await this.workspaces.findAllIds();
    }

    return owner.clientId ? [owner.clientId] : [];
  }

  /** `null` when the agent manager does not answer. The next run of the job tries again. */
  async findAgents(clientId: string, purpose: string): Promise<WorkspaceEnvironment[] | null> {
    try {
      const agents: WorkspaceEnvironment[] = [];

      for (;;) {
        const page = await this.environments.getClientAgents(clientId, ENVIRONMENTS_PAGE_SIZE, agents.length);

        agents.push(...page);

        if (page.length < ENVIRONMENTS_PAGE_SIZE) {
          return agents;
        }
      }
    } catch (error: unknown) {
      const err = error as { message?: string };

      this.logger.warn(`Skipping ${purpose} for client ${clientId}: ${err.message ?? 'unknown'}`);

      return null;
    }
  }

  private async markOutdated(file: OpencodeLayerFileEntity, clientId: string, agentId: string): Promise<void> {
    let target = await this.targets.findByFileAndAgent(file.id, agentId);

    if (!target) {
      target = this.targets.create({ fileId: file.id, clientId, agentId, syncStatus: 'pending' });
    } else if (target.syncedSha !== file.contentSha) {
      target.syncStatus = 'pending';
      target.lastError = null;
    }

    await this.targets.save(target);
  }

  private async emitFile(file: OpencodeLayerFileEntity, clientId: string, agentId: string): Promise<void> {
    const target = await this.targets.findByFileAndAgent(file.id, agentId);

    try {
      await this.writeToContainer(file, clientId, agentId);

      if (target) {
        target.syncStatus = 'synced';
        target.syncedSha = file.contentSha;
        target.lastError = null;
        target.lastSyncedAt = new Date();
        await this.targets.save(target);
      }
    } catch (error: unknown) {
      const message = (error as { message?: string }).message ?? 'emit failed';

      this.logger.debug(`Layer file emit failed for agent ${agentId}: ${message}`);

      if (target) {
        const alreadyReported = target.syncStatus === 'failed' && target.lastError === message;

        target.syncStatus = 'failed';
        target.lastError = message;
        await this.targets.save(target);

        if (!alreadyReported) {
          // Only a general code, because the message can contain paths and names of hosts.
          this.notices.publishAgentConfigSyncFailed({
            clientId,
            agentId,
            revision: file.contentSha,
            target: 'files',
            code: 'emit_failed',
          });
        }
      }
    }
  }

  private async writeToContainer(file: OpencodeLayerFileEntity, clientId: string, agentId: string): Promise<void> {
    const path = toEmittedLayerPath(file.scope, file.path);
    const isDirectory = file.entryKind === 'directory';

    // Rows from before the restriction of workspace paths can still be outside of the allowed folders.
    if (!isLayerPathAllowedForScope(file.scope, file.path, { allowRootAncestors: isDirectory })) {
      throw new Error('Workspace layer path is outside the allowed roots');
    }

    if (isDirectory) {
      await this.environmentFiles.createSystemFileOrDirectory(clientId, agentId, path, { type: 'directory' });
    } else {
      await this.environmentFiles.writeSystemFile(clientId, agentId, path, Buffer.from(file.content ?? '', 'utf8'), {
        contentType: 'text/plain; charset=utf-8',
      });
    }
  }
}
