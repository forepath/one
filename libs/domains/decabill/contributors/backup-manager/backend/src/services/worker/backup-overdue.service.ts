import { NOTICES, type NoticesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { BackupPlansRepository } from '../../repositories/backup-plans.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { backupServiceName } from '../../utils/backup-access.utils';
import { overdueBaseline } from '../../utils/backup-plan.utils';
import { isBackupOverdue } from '../../utils/backup-schedule.utils';
import { BackupAccessService } from '../backup-access.service';
import { BackupEventsService } from '../backup-events.service';

import { BackupStorageService } from './backup-storage.service';

/** Reports plans that have no backup for too long. */
@Injectable()
export class BackupOverdueService {
  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly runs: BackupRunsRepository,
    private readonly access: BackupAccessService,
    private readonly storage: BackupStorageService,
    private readonly events: BackupEventsService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
  ) {}

  async reportOverdue(now: Date): Promise<void> {
    const candidates = (await this.plans.listEnabled()).filter(
      (plan) => !plan.overdueNotifiedAt && isBackupOverdue(plan.schedule, plan.activeSince, now),
    );
    const latest = await this.runs.listLatestByPlans(
      candidates.map((plan) => plan.id),
      true,
    );

    for (const plan of candidates) {
      const target = await this.storage.findTargetOf(plan);
      const success = latest.get(plan.id) ?? null;

      if (!target || !isBackupOverdue(plan.schedule, overdueBaseline(plan, target, success), now)) continue;

      const context = await this.access.find(plan.subscriptionId, plan.subscriptionItemId);

      if (!context || context.item.suspendedAt) continue;

      await this.plans.update(plan.id, { overdueNotifiedAt: now });
      this.events.reportOverdue(
        plan,
        backupServiceName(context.item, context.subscription),
        success?.finishedAt ?? null,
      );
      this.notices.signalStateChange();
    }
  }
}
