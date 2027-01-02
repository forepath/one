import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';
import type { OpencodeConfigSyncPayload } from '../types/opencode-jobs.types';

import { OpencodeConfigSyncFinder } from './opencode-config-sync-finder.job';

@Injectable()
export class OpencodeConfigSyncRunner implements JobRunner<OpencodeConfigSyncPayload> {
  constructor(private readonly service: OpencodeConfigSyncTargetsService) {}

  async run({ targetId }: OpencodeConfigSyncPayload): Promise<void> {
    await this.service.syncTargetById(targetId);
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
