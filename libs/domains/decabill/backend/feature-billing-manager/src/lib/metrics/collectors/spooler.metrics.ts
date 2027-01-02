import { OUTPUT_API, type OutputApi, SPOOL_JOB_STATUSES } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class SpoolerMetrics implements MetricsCollector {
  readonly area = 'spooler';

  constructor(
    private readonly gauges: TenantGaugesService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates('decabill.spooler.jobs', tenantId, SPOOL_JOB_STATUSES, await this.output.countJobs());
  }
}
