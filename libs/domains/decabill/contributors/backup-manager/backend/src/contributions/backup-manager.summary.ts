import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { BackupStatisticsService } from '../services/backup-statistics.service';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its plans. */
@Injectable()
export class BackupManagerSummary {
  constructor(private readonly statistics: BackupStatisticsService) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    return await this.statistics.getSummary(ctx.subscriptionItemId);
  }
}
