import type { JobFinder } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import { OpencodeLayerFilesSyncService } from '../services/opencode-layer-files-sync.service';
import type { OpencodeLayerFilesSyncPayload } from '../types/opencode-jobs.types';

/** Finds the agents for the job `opencode-layer-files-sync`. */
@Injectable()
export class OpencodeLayerFilesSyncFinder implements JobFinder<OpencodeLayerFilesSyncPayload> {
  constructor(private readonly service: OpencodeLayerFilesSyncService) {}

  async find(): Promise<OpencodeLayerFilesSyncPayload[]> {
    return (await this.service.listPendingTargetIds(OPENCODE_SETTINGS.values.layerFilesSyncBatchSize)).map(
      (targetId) => ({ targetId }),
    );
  }
}
