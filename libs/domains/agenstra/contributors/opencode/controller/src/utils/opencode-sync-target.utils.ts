import { NotFoundException } from '@nestjs/common';

import type { OpencodeConfigSyncSummaryDto } from '../dto/opencode-config.dto';
import type { OpencodeConfigSyncTargetEntity } from '../entities/opencode-config-sync-target.entity';

/** Words of the agent manager for an environment that does not exist, as an error or in the result. */
export function isAgentGoneMessage(message: string | null | undefined, agentId: string): boolean {
  const match = /Agent with ID '?([0-9a-f-]{36})'? not found/i.exec(message ?? '');

  return match?.[1]?.toLowerCase() === agentId.toLowerCase();
}

/** Only when the agent manager names this environment. An older one without the route also answers with 404. */
export function isAgentGoneError(error: unknown, agentId: string): boolean {
  return error instanceof NotFoundException && isAgentGoneMessage(error.message, agentId);
}

export function toSyncSummary(target: OpencodeConfigSyncTargetEntity | null): OpencodeConfigSyncSummaryDto {
  return {
    syncStatus: target?.syncStatus ?? 'pending',
    desiredRevision: target?.desiredRevision,
    appliedRevision: target?.appliedRevision,
    lastError: target?.lastError ?? null,
    lastSyncedAt: target?.lastSyncedAt ?? null,
    unavailableModels: target?.unavailableModels?.length ? target.unavailableModels : null,
  };
}
