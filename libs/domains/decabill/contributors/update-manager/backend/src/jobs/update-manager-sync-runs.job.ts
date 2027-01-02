import {
  type ContributorJobContext,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';
import { UpdateManagerHostService } from '../services/update-manager-host.service';
import { UpdateManagerRunsService } from '../services/update-manager-runs.service';

/** A run without host contact for this long (service gone or unreachable) is failed. */
const UNREACHABLE_RUN_TIMEOUT_MS = 24 * 60 * 60 * 1000;

/** Finishes tasks that have ended on their server, so that their events go out without anybody looking. */
@Injectable()
export class UpdateManagerSyncRunsJob implements ContributorJobHandler<ContributorJobContext> {
  private readonly logger = new Logger(UpdateManagerSyncRunsJob.name);

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly host: UpdateManagerHostService,
    private readonly runsRepository: UpdateManagerRunsRepository,
    private readonly runs: UpdateManagerRunsService,
  ) {}

  async run(ctx: ContributorJobContext): Promise<void> {
    const byItem = new Map<string, UpdateManagerRunEntity[]>();

    for (const run of await this.runsRepository.listRunning()) {
      byItem.set(run.subscriptionItemId, [...(byItem.get(run.subscriptionItemId) ?? []), run]);
    }

    for (const [itemId, runs] of byItem) {
      const item = await this.services.findByIdAndSubscriptionId(itemId, runs[0].subscriptionId);

      if (item && (await this.syncItem(item, runs))) continue;

      for (const run of runs) {
        if (!item || ctx.now.getTime() - run.startedAt.getTime() > UNREACHABLE_RUN_TIMEOUT_MS) {
          await this.runs.failRun(run, 'The server could not be reached to finish this task.');
        }
      }
    }
  }

  /** Returns false when the server could not be asked. */
  private async syncItem(item: ServiceRecord, runs: readonly UpdateManagerRunEntity[]): Promise<boolean> {
    try {
      if (!(await this.host.canExecute(item))) return false;

      await this.runs.syncRunsForItem(item, runs);

      return true;
    } catch (error: unknown) {
      this.logger.warn(
        `Update Manager run sync failed for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );

      return false;
    }
  }
}
