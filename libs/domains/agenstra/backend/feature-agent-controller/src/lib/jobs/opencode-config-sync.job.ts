import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';

export interface OpencodeConfigSyncPayload {
  targetId: string;
}

const batchSize = () => parseInt(process.env.OPENCODE_CONFIG_SYNC_BATCH_SIZE ?? '10', 10);

@Injectable()
export class OpencodeConfigSyncFinder implements JobFinder<OpencodeConfigSyncPayload> {
  constructor(private readonly service: OpencodeConfigSyncTargetsService) {}

  async find(): Promise<OpencodeConfigSyncPayload[]> {
    const size = batchSize();
    // Agents that wait already come first, so that a new version for everybody cannot hold them up.
    const pending = await this.service.findPendingTargetIds(size);
    const remaining = Math.max(0, size - pending.length);
    const outdated = remaining > 0 ? await this.service.reconcileOutdatedSyncedTargets(remaining) : [];

    return [...new Set([...pending, ...outdated])].slice(0, size).map((targetId) => ({ targetId }));
  }
}

@Injectable()
export class OpencodeConfigSyncRunner implements JobRunner<OpencodeConfigSyncPayload> {
  constructor(private readonly service: OpencodeConfigSyncTargetsService) {}

  async run({ targetId }: OpencodeConfigSyncPayload): Promise<void> {
    await this.service.processTargetById(targetId);
  }
}

/** Writes the configuration to an agent. */
export const opencodeConfigSyncJob = defineJob<OpencodeConfigSyncPayload>({
  name: 'opencode-config-sync',
  queue: 'workspaces',
  schedule: { every: '30s', setting: 'OPENCODE_CONFIG_SYNC_INTERVAL_MS' },
  find: OpencodeConfigSyncFinder,
  run: OpencodeConfigSyncRunner,
  id: ({ targetId }) => ['opencode-config:target', targetId],
  timeout: '10m',
  visible: ['targetId'],
});
