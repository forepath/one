import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OpencodeLayerFilesService } from '../services/opencode-layer-files.service';

export interface OpencodeLayerFilesSyncPayload {
  targetId: string;
}

const batchSize = () => parseInt(process.env.OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE ?? '20', 10);

@Injectable()
export class OpencodeLayerFilesSyncFinder implements JobFinder<OpencodeLayerFilesSyncPayload> {
  constructor(private readonly service: OpencodeLayerFilesService) {}

  async find(): Promise<OpencodeLayerFilesSyncPayload[]> {
    return (await this.service.findPendingTargetIds(batchSize())).map((targetId) => ({ targetId }));
  }
}

@Injectable()
export class OpencodeLayerFilesSyncRunner implements JobRunner<OpencodeLayerFilesSyncPayload> {
  constructor(private readonly service: OpencodeLayerFilesService) {}

  async run({ targetId }: OpencodeLayerFilesSyncPayload): Promise<void> {
    await this.service.processTargetById(targetId);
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
