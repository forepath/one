import {
  CONFIGURATION_NOTICES,
  type ConfigurationNoticesApi,
  WORKSPACE_ENVIRONMENTS,
  type WorkspaceEnvironmentsApi,
  WORKSPACES,
  type WorkspacesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { EffectivePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { OpencodeConfigSyncSummaryDto } from '../dto/opencode-config.dto';
import type { OpencodeConfigSyncTargetEntity } from '../entities/opencode-config-sync-target.entity';
import { OpencodeConfigSyncTargetsRepository } from '../repositories/opencode-config-sync-targets.repository';
import { hashConfigRevision, hashEgressRevision } from '../utils/opencode-sync-revision.utils';
import { isAgentGoneError, isAgentGoneMessage, toSyncSummary } from '../utils/opencode-sync-target.utils';

import { OpencodeEffectiveConfigSyncService } from './opencode-effective-config-sync.service';

/**
 * Durable per-agent OpenCode config sync targets.
 * Marks pending on config changes; coordinator/unit jobs retry pending+failed.
 */
@Injectable()
export class OpencodeConfigSyncTargetsService {
  private readonly logger = new Logger(OpencodeConfigSyncTargetsService.name);

  constructor(
    private readonly targets: OpencodeConfigSyncTargetsRepository,
    private readonly effectiveConfigSync: OpencodeEffectiveConfigSyncService,
    @Inject(WORKSPACES) private readonly workspaces: WorkspacesApi,
    @Inject(WORKSPACE_ENVIRONMENTS) private readonly environments: WorkspaceEnvironmentsApi,
    @Inject(CONFIGURATION_NOTICES) private readonly notices: ConfigurationNoticesApi,
  ) {}

  async getSummaryForAgent(agentId: string): Promise<OpencodeConfigSyncSummaryDto | null> {
    const target = await this.targets.findByAgentId(agentId);

    return target ? toSyncSummary(target) : null;
  }

  /** Recompute desired revision and set pending for one agent. */
  async markAgentPending(clientId: string, agentId: string): Promise<OpencodeConfigSyncTargetEntity> {
    const { effective, secrets, platformPolicy } = await this.effectiveConfigSync.buildEffectivePayload(
      clientId,
      agentId,
    );
    const desiredRevision = hashConfigRevision(effective, secrets, platformPolicy);
    let target = await this.targets.findByAgentId(agentId);

    if (!target) {
      target = this.targets.create({
        clientId,
        agentId,
        desiredRevision,
        syncStatus: 'pending',
        lastError: null,
      });
    } else {
      target.clientId = clientId;
      target.desiredRevision = desiredRevision;
      target.syncStatus = 'pending';
      target.lastError = null;
    }

    return await this.targets.save(target);
  }

  /** Mark every agent for a workspace pending (paged). */
  async markClientPending(clientId: string): Promise<number> {
    let marked = 0;
    const pageSize = 100;
    let offset = 0;

    for (;;) {
      const agents = await this.environments.getClientAgents(clientId, pageSize, offset);

      if (agents.length === 0) {
        break;
      }

      for (const agent of agents) {
        try {
          await this.markAgentPending(clientId, agent.id);
          marked += 1;
        } catch (error: unknown) {
          const err = error as { message?: string };

          this.logger.warn(`Failed to mark OpenCode sync pending for agent ${agent.id}: ${err.message ?? 'unknown'}`);
        }
      }

      if (agents.length < pageSize) {
        break;
      }

      offset += pageSize;
    }

    return marked;
  }

  /** Mark every agent across all clients pending. */
  async markAllPending(): Promise<number> {
    const clientIds = await this.workspaces.findAllIds();
    let marked = 0;

    for (const clientId of clientIds) {
      marked += await this.markClientPending(clientId);
    }

    return marked;
  }

  /**
   * Mark pending and immediately attempt sync (Save feels instant for running agents).
   * Durable retry covers misses via BullMQ.
   */
  async markAndProcessAgent(clientId: string, agentId: string): Promise<OpencodeConfigSyncSummaryDto> {
    const target = await this.markAgentPending(clientId, agentId);

    await this.syncTargetById(target.id);

    return toSyncSummary(await this.targets.findById(target.id));
  }

  /** Mark all agents for a client pending, then process each immediately (best-effort). */
  async markAndProcessClient(clientId: string): Promise<void> {
    await this.markClientPending(clientId);
    const ids = await this.targets.listPendingIds(200, clientId);

    for (const targetId of ids) {
      await this.syncTargetById(targetId);
    }
  }

  /** Drop the sync target of an agent that was deleted (nothing left to sync). */
  async removeAgentTarget(clientId: string, agentId: string): Promise<void> {
    await this.targets.delete({ clientId, agentId });
  }

  /** Mark every agent pending, then process a first batch immediately. */
  async markAndProcessAll(): Promise<void> {
    await this.markAllPending();
    const ids = await this.targets.listPendingIds(50);

    for (const targetId of ids) {
      await this.syncTargetById(targetId);
    }
  }

  async listPendingTargetIds(max: number): Promise<string[]> {
    return await this.targets.listPendingIds(max);
  }

  /**
   * Recompute desired revisions for synced targets; mark pending when platform wire / overlays drift.
   * Returns ids newly marked pending (capped by max).
   */
  async reconcileOutdatedSyncedTargets(max: number): Promise<string[]> {
    if (max <= 0) {
      return [];
    }

    const synced = await this.targets.listSynced(Math.max(max * 4, max));
    const pendingIds: string[] = [];

    for (const target of synced) {
      if (pendingIds.length >= max) {
        break;
      }

      try {
        const { effective, secrets, platformPolicy } = await this.effectiveConfigSync.buildEffectivePayload(
          target.clientId,
          target.agentId,
        );
        const desiredRevision = hashConfigRevision(effective, secrets, platformPolicy);

        if (desiredRevision === target.appliedRevision && desiredRevision === target.desiredRevision) {
          continue;
        }

        target.desiredRevision = desiredRevision;
        target.syncStatus = 'pending';
        target.lastError = null;
        await this.targets.save(target);
        pendingIds.push(target.id);
      } catch (error: unknown) {
        if (isAgentGoneError(error, target.agentId)) {
          await this.pruneGoneTarget(target);
          continue;
        }

        const err = error as { message?: string };

        this.logger.warn(`Failed to reconcile OpenCode sync target ${target.id}: ${err.message ?? 'unknown'}`);
      }
    }

    return pendingIds;
  }

  async syncTargetById(targetId: string): Promise<void> {
    const target = await this.targets.findById(targetId);

    if (!target) {
      return;
    }

    if (target.syncStatus === 'synced' && target.appliedRevision === target.desiredRevision) {
      return;
    }

    const previousStatus = target.syncStatus;
    const previousError = target.lastError ?? null;

    try {
      const result = await this.effectiveConfigSync.syncAgent(target.clientId, target.agentId);

      if (result.ok) {
        target.syncStatus = 'synced';
        target.appliedRevision = target.desiredRevision;
        target.lastError = null;
        target.lastSyncedAt = new Date();
        target.unavailableModels = result.unavailableModels?.length ? result.unavailableModels : null;
        this.notifyEgressApplied(target, result.platformPolicy);
      } else if (isAgentGoneMessage(result.error, target.agentId)) {
        await this.pruneGoneTarget(target);

        return;
      } else {
        // No container / not healthy → keep pending for retry; hard apply errors → failed.
        const defer = result.defer === true;

        target.syncStatus = defer ? 'pending' : 'failed';
        target.lastError = result.error ?? 'sync failed';
        this.notifyEgressFailed(target, result.platformPolicy, previousError);

        if (!defer) {
          this.notifySyncFailed(
            target,
            previousStatus,
            previousError,
            (target.lastError ?? '').startsWith('Egress policy not applied')
              ? 'egress_policy_not_applied'
              : 'apply_failed',
          );
        }
      }

      await this.targets.save(target);
    } catch (error: unknown) {
      if (isAgentGoneError(error, target.agentId)) {
        await this.pruneGoneTarget(target);

        return;
      }

      const msg = error instanceof Error ? error.message : String(error);

      this.logger.warn(`OpenCode config sync failed for target ${target.id}: ${msg}`);
      target.syncStatus = 'failed';
      target.lastError = msg;
      this.notifySyncFailed(target, previousStatus, previousError, 'sync_error');
      await this.targets.save(target);
    }
  }

  /** Remove a target whose agent no longer exists on the manager (deleted out of band / manager reset). */
  private async pruneGoneTarget(target: OpencodeConfigSyncTargetEntity): Promise<void> {
    await this.targets.delete({ id: target.id });
    this.logger.log(
      `Removed OpenCode sync target ${target.id}: agent ${target.agentId} no longer exists on the agent-manager`,
    );
  }

  /**
   * `agent_config.sync_failed` on a hard failure (deferred retries excluded), once per distinct error. Only a generic
   * code is published, never the raw message.
   */
  private notifySyncFailed(
    target: OpencodeConfigSyncTargetEntity,
    previousStatus: string,
    previousError: string | null,
    code: 'egress_policy_not_applied' | 'apply_failed' | 'sync_error',
  ): void {
    if (previousStatus === 'failed' && previousError === target.lastError) {
      return;
    }

    this.notices.publishAgentConfigSyncFailed({
      clientId: target.clientId,
      agentId: target.agentId,
      revision: target.desiredRevision,
      target: 'config',
      code,
    });
  }

  /** `egress.policy_applied` once per new effective egress policy (not on every unrelated config sync). */
  private notifyEgressApplied(
    target: OpencodeConfigSyncTargetEntity,
    platformPolicy: EffectivePlatformSecurityPolicy | undefined,
  ): void {
    const egressRevision = hashEgressRevision(platformPolicy);

    if (!egressRevision || egressRevision === target.appliedEgressRevision) {
      return;
    }

    const firstApplyOfDefault = !target.appliedEgressRevision && platformPolicy?.egress.mode === 'off';

    target.appliedEgressRevision = egressRevision;

    if (firstApplyOfDefault) {
      return;
    }

    this.notices.publishEgressPolicy('egress.policy_applied', target.clientId, {
      agentId: target.agentId,
      mode: platformPolicy?.egress.mode ?? 'off',
      revision: egressRevision,
    });
  }

  /** `egress.policy_failed` when the manager could not apply the egress policy (deduplicated per error). */
  private notifyEgressFailed(
    target: OpencodeConfigSyncTargetEntity,
    platformPolicy: EffectivePlatformSecurityPolicy | undefined,
    previousError: string | null,
  ): void {
    const error = target.lastError ?? '';

    if (!error.startsWith('Egress policy not applied') || error === previousError) {
      return;
    }

    this.notices.publishEgressPolicy('egress.policy_failed', target.clientId, {
      agentId: target.agentId,
      mode: platformPolicy?.egress.mode ?? 'off',
      revision: hashEgressRevision(platformPolicy),
      error,
    });
  }
}
