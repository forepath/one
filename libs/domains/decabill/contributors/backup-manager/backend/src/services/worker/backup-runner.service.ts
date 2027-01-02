import { Injectable, Logger } from '@nestjs/common';

import { errorMessage } from '../../utils/backup-errors.utils';

import { BackupOverdueService } from './backup-overdue.service';
import { BackupQueueService } from './backup-queue.service';
import { BackupRemovalService } from './backup-removal.service';
import { BackupRestoreFollowerService } from './backup-restore-follower.service';
import { BackupRunFollowerService } from './backup-run-follower.service';
import { BackupStartsService } from './backup-starts.service';

/**
 * Works through backups, restores and removals: queues due plans, starts one task per server, follows running ones and
 * finishes them. Every status change is a conditional update, so the API process (kick after a click) and the worker
 * can run this at the same time. The work itself runs detached on the server and survives restarts of Decabill.
 */
@Injectable()
export class BackupRunnerService {
  private readonly logger = new Logger(BackupRunnerService.name);
  private kicked: Promise<void> | null = null;

  constructor(
    private readonly queue: BackupQueueService,
    private readonly runFollower: BackupRunFollowerService,
    private readonly restoreFollower: BackupRestoreFollowerService,
    private readonly starts: BackupStartsService,
    private readonly removal: BackupRemovalService,
    private readonly overdue: BackupOverdueService,
  ) {}

  /** Starts queued work right after a click (the worker job would do it within its interval). */
  startSoon(): void {
    this.kicked ??= this.starts
      .startQueued()
      .catch((error: unknown) => this.logger.warn(`Starting backups failed: ${errorMessage(error)}`))
      .finally(() => {
        this.kicked = null;
      });
  }

  /** Everything that is due for one tenant. A step that fails does not stop the others. */
  async runOnce(now = new Date()): Promise<void> {
    const steps: Array<[string, () => Promise<void>]> = [
      ['queue', () => this.queue.addDue(now)],
      ['follow', () => this.runFollower.followAll(now)],
      ['restores', () => this.restoreFollower.followAll(now)],
      ['start', () => this.starts.startQueued()],
      ['cleanup', () => this.removal.removeExpired(now)],
      ['overdue', () => this.overdue.reportOverdue(now)],
      ['prune', () => this.removal.pruneHistory(now)],
    ];

    for (const [name, step] of steps) {
      try {
        await step();
      } catch (error) {
        this.logger.warn(`Backup step ${name} failed: ${errorMessage(error)}`);
      }
    }
  }
}
