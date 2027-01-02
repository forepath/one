import { defineJob, enabledBySetting, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { MeterCollectJobHandler } from '../services/meter-collect.job-handler';

export interface MeterCollectPayload {
  tenantId: string;
}

export const isMeterCollectEnabled = enabledBySetting('BILLING_METER_COLLECT_ENABLED', true);

@Injectable()
export class MeterCollectRunner implements JobRunner<MeterCollectPayload> {
  constructor(private readonly handler: MeterCollectJobHandler) {}

  async run({ tenantId }: MeterCollectPayload): Promise<void> {
    if (isMeterCollectEnabled()) {
      await this.handler.processTenant(tenantId);
    }
  }
}

/** Reads the meters of usage-based services of a tenant. */
export const meterCollectJob = defineJob<MeterCollectPayload>({
  name: 'meter-collect',
  queue: 'metering',
  schedule: { every: '60s', setting: 'BILLING_METER_COLLECT_INTERVAL', enabled: isMeterCollectEnabled },
  per: 'tenant',
  run: MeterCollectRunner,
  id: ({ tenantId }) => ['meter-collect', 'tenant', tenantId],
  timeout: '30m',
});
