import { isDetachedRunStarted, type ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';

import { START_TIMEOUT_MS } from '../../constants/backup-worker.constants';
import type { BackupErrorCode } from '../../types/backup-model.types';
import type { BackupHostResult } from '../../types/backup-results.types';
import { errorMessage } from '../../utils/backup-errors.utils';
import { parseBackupHostResult } from '../../utils/backup-parse.utils';
import {
  buildBackupRecoverScript,
  buildBackupStartScript,
  buildBackupStatusScript,
  buildBackupStopScript,
} from '../../utils/scripts/backup-host-script.utils';
import { BackupAccessService } from '../backup-access.service';
import { BackupHostService } from '../backup-host.service';
import { BackupSetupService } from '../backup-setup.service';

/** Starts, reads and stops what runs detached on a server. */
@Injectable()
export class BackupHostTasksService {
  private readonly logger = new Logger(BackupHostTasksService.name);

  constructor(
    private readonly access: BackupAccessService,
    private readonly host: BackupHostService,
    private readonly setup: BackupSetupService,
  ) {}

  /** Null when started. The tools are installed first when they are missing. */
  async start(item: ServiceRecord, runId: string, script: string, env: string): Promise<BackupErrorCode | null> {
    if ((await this.setup.probe(item)) !== 'ready' && !(await this.setup.install(item))) {
      return (await this.host.canReach(item)) ? 'tools_missing' : 'server_unreachable';
    }

    try {
      const result = await this.host.run(item, buildBackupStartScript(runId, script), {
        input: env,
        timeoutMs: START_TIMEOUT_MS,
      });

      if (result.code === 0 && isDetachedRunStarted(result.stdout)) return null;

      this.logger.warn(`Backup task ${runId} did not start on item ${item.id}: exit ${result.code}`);

      return 'backup_failed';
    } catch (error) {
      this.logger.warn(`Backup task ${runId} did not start on item ${item.id}: ${errorMessage(error)}`);

      return 'server_unreachable';
    }
  }

  async readResult(item: ServiceRecord, runId: string): Promise<BackupHostResult | null> {
    try {
      const result = await this.host.run(item, buildBackupStatusScript(runId), { waitForSshMs: 10_000 });

      return result.code === 0 ? parseBackupHostResult(result.stdout, runId) : null;
    } catch {
      // Not reachable right now (restart, network): looked at again next time.
      return null;
    }
  }

  async stop(subscriptionId: string, itemId: string, runId: string): Promise<void> {
    const context = await this.access.find(subscriptionId, itemId);

    if (!context) return;

    await this.host
      .run(context.item, buildBackupStopScript(runId), { timeoutMs: 120_000 })
      .catch((error: unknown) => this.logger.warn(`Stopping ${runId} failed: ${errorMessage(error)}`));
  }

  async recover(item: ServiceRecord, runId: string): Promise<void> {
    await this.host
      .run(item, buildBackupRecoverScript(runId), { timeoutMs: 120_000 })
      .catch((error: unknown) => this.logger.warn(`Recovering ${runId} failed: ${errorMessage(error)}`));
  }
}
