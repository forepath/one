import {
  buildDetachedRunCleanupScript,
  NOTICES,
  type NoticesApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import {
  UPDATE_MANAGER_HISTORY_SCRIPT,
  UPDATE_MANAGER_OVERVIEW_SCRIPT,
} from '../constants/update-manager-probe-scripts.constants';
import { UPDATE_MANAGER_MODULE_KEY, UPDATE_MANAGER_RUN_MODULE } from '../constants/update-manager.constants';
import { UpdateManagerSummariesRepository } from '../repositories/update-manager-summaries.repository';
import type { UpdateManagerHistoryEntry, UpdateManagerHostProbe } from '../types/update-manager-host.types';
import { parseUpdateManagerHistory } from '../utils/update-manager-history.utils';
import { updateManagerStateNotices, updateManagerStateResolutions } from '../utils/update-manager-notices.utils';
import { toSummaryInput } from '../utils/update-manager-overview.utils';
import { parseUpdateManagerProbe } from '../utils/update-manager-probe.utils';

import { UpdateManagerHostService } from './update-manager-host.service';

/** Probe and history read local caches; store listings (snap, flatpak, brew) stop after 45 seconds each. */
const PROBE_TIMEOUT_MS = 180_000;

/** Reads the state of the packages on a server and keeps a summary of it, with the notices that follow from it. */
@Injectable()
export class UpdateManagerStatusService {
  private readonly logger = new Logger(UpdateManagerStatusService.name);

  constructor(
    private readonly host: UpdateManagerHostService,
    private readonly summaries: UpdateManagerSummariesRepository,
    @Inject(NOTICES) private readonly notices: NoticesApi,
  ) {}

  async readStatus(item: ServiceRecord, prefix = ''): Promise<UpdateManagerHostProbe> {
    const result = await this.host.run(item, `${prefix}${UPDATE_MANAGER_OVERVIEW_SCRIPT}`, {
      timeoutMs: PROBE_TIMEOUT_MS,
    });

    if (result.code !== 0 || !(result.stdout ?? '').includes('@@end')) {
      this.logger.warn(`Update Manager probe failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('The package state of the server could not be read');
    }

    return parseUpdateManagerProbe(result.stdout);
  }

  async readHistory(item: ServiceRecord): Promise<UpdateManagerHistoryEntry[]> {
    const result = await this.host.run(item, UPDATE_MANAGER_HISTORY_SCRIPT, { timeoutMs: PROBE_TIMEOUT_MS });

    if (result.code !== 0) {
      this.logger.warn(`Update Manager history failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('The package history could not be read');
    }

    return parseUpdateManagerHistory(result.stdout);
  }

  /** Check job: reads the state, stores the summary and removes old run files on the server. */
  async checkItem(item: ServiceRecord, retentionDays: number): Promise<void> {
    const cleanup = buildDetachedRunCleanupScript({ module: UPDATE_MANAGER_RUN_MODULE, days: retentionDays });

    await this.saveSummary(item, await this.readStatus(item, `${cleanup}\n`));
  }

  /** Stores the state for the page of the service. A failure is only logged: the state itself was read. */
  async saveSummary(item: ServiceRecord, probe: UpdateManagerHostProbe): Promise<void> {
    try {
      const previous = await this.summaries.findByItemId(item.id);
      const summary = toSummaryInput(item, probe);

      await this.summaries.upsert(summary);

      // `addon.notice` on state transitions only (security updates became pending, reboot became required), and their
      // resolutions on the way back (no security updates pending, no reboot required anymore).
      const notify = this.notices.forModule(UPDATE_MANAGER_MODULE_KEY, {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
      });

      for (const notice of updateManagerStateNotices(previous, summary)) {
        notify(notice);
      }

      for (const resolution of updateManagerStateResolutions(previous, summary)) {
        notify.resolve?.(resolution);
      }

      // The action center derives "reboot required" / "security updates pending" from the summary: refresh on changes.
      if (
        !previous ||
        previous.rebootRequired !== summary.rebootRequired ||
        previous.securityCount > 0 !== summary.securityCount > 0
      ) {
        this.notices.signalStateChange();
      }
    } catch (error) {
      this.logger.warn(
        `Update Manager summary not stored for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
