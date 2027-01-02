import { Injectable } from '@nestjs/common';

import { SpoolJobsRepository } from '../../spooler/spool-jobs.repository';
import { SPOOL_JOB_STATUSES } from '../../spooler/spooler.constants';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class SpoolerMetrics implements MetricsCollector {
  readonly area = 'spooler';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly spoolJobsRepository: SpoolJobsRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates(
      'decabill.spooler.jobs',
      tenantId,
      SPOOL_JOB_STATUSES,
      await this.spoolJobsRepository.countByStatus(),
    );
  }
}
