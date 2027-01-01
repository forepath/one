import {
  defineJob,
  type FoundPayload,
  getTenantIdOrDefault,
  type JobFinder,
  type JobRunner,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AddonMetricsCollectorService } from '../metrics/addon-metrics-collector.service';

export interface AddonMetricsCollectPayload {
  tenantId: string;
  subscriptionAddonId: string;
}

@Injectable()
export class AddonMetricsCollectFinder implements JobFinder<FoundPayload<AddonMetricsCollectPayload>> {
  constructor(private readonly collector: AddonMetricsCollectorService) {}

  async find(): Promise<Array<FoundPayload<AddonMetricsCollectPayload>>> {
    const ids = await this.collector.findCollectableIds(getTenantIdOrDefault());

    return ids.map((subscriptionAddonId) => ({ subscriptionAddonId }));
  }
}

@Injectable()
export class AddonMetricsCollectRunner implements JobRunner<AddonMetricsCollectPayload> {
  constructor(private readonly collector: AddonMetricsCollectorService) {}

  async run({ subscriptionAddonId }: AddonMetricsCollectPayload): Promise<void> {
    await this.collector.collect(subscriptionAddonId);
  }
}

/** Runs the metrics script of an add-on on its servers. One job per add-on, so that a slow server holds up nobody. */
export const addonMetricsCollectJob = defineJob<AddonMetricsCollectPayload>({
  name: 'addon-metrics-collect',
  queue: 'metering',
  schedule: { every: '5m', setting: 'BILLING_ADDON_METRICS_COLLECT_INTERVAL' },
  per: 'tenant',
  find: AddonMetricsCollectFinder,
  run: AddonMetricsCollectRunner,
  id: ({ tenantId, subscriptionAddonId }) => ['addon-metrics-collect', tenantId, subscriptionAddonId],
  // The next run is never far, and a second try would record the same moment twice.
  attempts: 1,
  timeout: '10m',
  visible: ['subscriptionAddonId'],
});
