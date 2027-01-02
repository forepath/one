import type { BillingAddonModule, MetricChart, MetricQuery } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { BackupStatisticsService } from '../services/backup-statistics.service';

type ChartContext = Parameters<NonNullable<BillingAddonModule['getMetrics']>>[0];

/** Charts about the size and duration of the backups of a service. */
@Injectable()
export class BackupManagerCharts {
  constructor(private readonly statistics: BackupStatisticsService) {}

  async getMetrics(ctx: ChartContext, query: MetricQuery): Promise<MetricChart[]> {
    return await this.statistics.getCharts(ctx.subscriptionItemId, query);
  }
}
