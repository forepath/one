import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AddonMetricsCollectorService } from '../metrics/addon-metrics-collector.service';

@Injectable()
export class AddonMetricsRetentionRunner implements JobRunner<object> {
  constructor(private readonly service: AddonMetricsCollectorService) {}

  async run(): Promise<void> {
    await this.service.deleteExpired();
  }
}

/** Deletes measurements of script add-ons past their retention. */
export const addonMetricsRetentionJob = defineJob({
  name: 'addon-metrics-retention',
  queue: 'maintenance',
  schedule: { every: '1h' },
  run: AddonMetricsRetentionRunner,
  lock: () => 'addon-metrics-retention',
  timeout: '15m',
});
