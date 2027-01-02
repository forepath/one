import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { updateCheckTarget } from '../constants/updates.constants';
import type { UpdateCheckJobPayload } from '../interfaces/updates.interfaces';
import { UpdateCheckService } from '../services/update-check.service';

@Injectable()
export class UpdateCheckRunner implements JobRunner<UpdateCheckJobPayload> {
  constructor(private readonly updates: UpdateCheckService) {}

  async run(): Promise<void> {
    await this.updates.runCheck();
  }
}

/** Looks for a new release once a day, and when an administrator asks for it. */
export const updateCheckJob = defineJob<UpdateCheckJobPayload>({
  ...updateCheckTarget,
  schedule: {
    cron: '0 0 * * *',
    setting: 'UPDATE_CHECK_CRON',
    tz: 'Europe/Berlin',
    tzSetting: 'UPDATE_CHECK_TIMEZONE',
  },
  lock: () => 'update-check',
  run: UpdateCheckRunner,
  timeout: '5m',
  visible: ['scopeKey', 'triggeredAt'],
});
