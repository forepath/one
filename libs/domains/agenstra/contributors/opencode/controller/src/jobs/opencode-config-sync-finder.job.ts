import type { JobFinder } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';
import type { OpencodeConfigSyncPayload } from '../types/opencode-jobs.types';

/** Finds the agents for the job `opencode-config-sync`. */
@Injectable()
export class OpencodeConfigSyncFinder implements JobFinder<OpencodeConfigSyncPayload> {
  constructor(private readonly service: OpencodeConfigSyncTargetsService) {}

  async find(): Promise<OpencodeConfigSyncPayload[]> {
    const size = OPENCODE_SETTINGS.values.configSyncBatchSize;
    // Agents that wait already come first, so that a new version for everybody cannot hold them up.
    const pending = await this.service.listPendingTargetIds(size);
    const remaining = Math.max(0, size - pending.length);
    const outdated = remaining > 0 ? await this.service.reconcileOutdatedSyncedTargets(remaining) : [];

    return [...new Set([...pending, ...outdated])].slice(0, size).map((targetId) => ({ targetId }));
  }
}
