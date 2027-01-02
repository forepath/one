import type { BillingAddonModule, MetricChart, MetricQuery } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { InterconnectSamplesService } from '../services/links/interconnect-samples.service';

type ChartContext = Parameters<NonNullable<BillingAddonModule['getMetrics']>>[0];

/** Charts about the links of a service. */
@Injectable()
export class InterconnectCharts {
  constructor(private readonly samples: InterconnectSamplesService) {}

  async getMetrics(ctx: ChartContext, query: MetricQuery): Promise<MetricChart[]> {
    return await this.samples.getMetrics(ctx.subscriptionId, ctx.subscriptionItemId, query);
  }
}
