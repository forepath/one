import type { AddonMetricsContext, MetricChart, MetricQuery } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AlertHostSamplesRepository } from '../repositories/alert-host-samples.repository';
import { hostChartsFromSamples } from '../utils/alert-host-charts.utils';

/** Same charts as the node agent's, from the values the add-on collected; none when it never had to. */
@Injectable()
export class AlertManagerCharts {
  constructor(private readonly samples: AlertHostSamplesRepository) {}

  async getMetrics({ subscriptionItemId }: AddonMetricsContext, query: MetricQuery): Promise<MetricChart[]> {
    const samples = await this.samples.listInRange(subscriptionItemId, query.from, query.to);

    return samples.length > 0 ? hostChartsFromSamples(samples) : [];
  }
}
