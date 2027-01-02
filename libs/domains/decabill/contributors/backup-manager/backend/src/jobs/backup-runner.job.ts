import { Injectable } from '@nestjs/common';

import { BackupRunnerService } from '../services/worker/backup-runner.service';

/** Periodic job: starts due backups, follows running ones, removes expired ones and reports overdue plans. */
@Injectable()
export class BackupRunnerJob {
  constructor(private readonly runner: BackupRunnerService) {}

  async run(): Promise<void> {
    await this.runner.runOnce();
  }
}
