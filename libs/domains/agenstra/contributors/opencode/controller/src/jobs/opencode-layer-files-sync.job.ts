import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { OpencodeLayerFilesSyncService } from '../services/opencode-layer-files-sync.service';
import type { OpencodeLayerFilesSyncPayload } from '../types/opencode-jobs.types';

import { OpencodeLayerFilesSyncFinder } from './opencode-layer-files-sync-finder.job';

@Injectable()
export class OpencodeLayerFilesSyncRunner implements JobRunner<OpencodeLayerFilesSyncPayload> {
  constructor(private readonly service: OpencodeLayerFilesSyncService) {}

  async run({ targetId }: OpencodeLayerFilesSyncPayload): Promise<void> {
    await this.service.syncTargetById(targetId);
  }
}

/** Writes the files of a configuration layer to an agent. */
export const opencodeLayerFilesSyncJob = defineJob<OpencodeLayerFilesSyncPayload>({
  name: 'opencode-layer-files-sync',
  queue: 'workspaces',
  schedule: { every: '30s', setting: 'OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS' },
  find: OpencodeLayerFilesSyncFinder,
  run: OpencodeLayerFilesSyncRunner,
  id: ({ targetId }) => ['opencode-layer-files:target', targetId],
  timeout: '10m',
  visible: ['targetId'],
});
