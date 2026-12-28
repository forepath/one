import { Injectable, Logger } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { BACKUP_SETUP_PURPOSE, BACKUP_TOOLS_DIR } from '../constants/backup-manager.constants';
import {
  BACKUP_READY_MARKER,
  BACKUP_REMOVED_MARKER,
  buildBackupInstallScript,
  buildBackupUninstallScript,
} from '../utils/backup-host-script.utils';

import { BackupHostService } from './backup-host.service';

/** Cloud-init of a fresh server can take a while. */
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const SETUP_TIMEOUT_MS = 25 * 60_000;

export type BackupToolsStatus = 'installing' | 'ready' | 'failed' | 'unknown';

/** Installs and removes restic and rclone on a server, in the background, one task per server at a time. */
@Injectable()
export class BackupSetupService {
  private readonly logger = new Logger(BackupSetupService.name);
  private readonly running = new Map<string, Promise<boolean>>();
  private readonly outcome = new Map<string, boolean>();

  constructor(private readonly host: BackupHostService) {}

  status(itemId: string): BackupToolsStatus {
    if (this.running.has(itemId)) return 'installing';

    const outcome = this.outcome.get(itemId);

    return outcome === undefined ? 'unknown' : outcome ? 'ready' : 'failed';
  }

  /** Resolves to whether the tools are ready; a running install is joined, never started twice. */
  install(item: SubscriptionItemEntity): Promise<boolean> {
    const active = this.running.get(item.id);

    if (active) return active;

    const task = this.run(item, buildBackupInstallScript(), BACKUP_READY_MARKER)
      .then((ready) => {
        this.outcome.set(item.id, ready);

        return ready;
      })
      .finally(() => this.running.delete(item.id));

    this.running.set(item.id, task);

    return task;
  }

  /** Reads the state from the server when this process does not know it. */
  async probe(item: SubscriptionItemEntity): Promise<BackupToolsStatus> {
    if (this.status(item.id) === 'unknown') {
      try {
        const result = await this.host.run(
          item,
          `test -x ${BACKUP_TOOLS_DIR}/bin/restic && test -x ${BACKUP_TOOLS_DIR}/bin/rclone && echo ${BACKUP_READY_MARKER}; exit 0`,
          { timeoutMs: 15_000, waitForSshMs: 5_000 },
        );

        if ((result.stdout ?? '').includes(BACKUP_READY_MARKER)) this.outcome.set(item.id, true);
      } catch {
        return 'unknown';
      }
    }

    return this.status(item.id);
  }

  async uninstall(item: SubscriptionItemEntity): Promise<void> {
    await this.running.get(item.id);
    this.outcome.delete(item.id);
    await this.run(item, buildBackupUninstallScript(), BACKUP_REMOVED_MARKER);
  }

  private async run(item: SubscriptionItemEntity, script: string, marker: string): Promise<boolean> {
    try {
      const result = await this.host.run(item, script, {
        purpose: BACKUP_SETUP_PURPOSE,
        mode: 'durable',
        timeoutMs: SETUP_TIMEOUT_MS,
        waitForSshMs: REACHABLE_TIMEOUT_MS,
      });

      if (result.code === 0 && (result.stdout ?? '').includes(marker)) return true;

      this.logger.warn(`Backup tools setup on item ${item.id} failed: exit ${result.code}`);
    } catch (error) {
      this.logger.warn(`Backup tools setup on item ${item.id} failed: ${(error as Error).message}`);
    }

    return false;
  }
}
