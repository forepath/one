import { Injectable } from '@nestjs/common';

import { CostCentersAdminService } from '../../cost-centers/services/cost-centers-admin.service';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

const COST_CENTER_STATES = ['active', 'scheduled', 'expired', 'inactive'] as const;

@Injectable()
export class CostCentersMetrics implements MetricsCollector {
  readonly area = 'cost-centers';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly costCentersAdminService: CostCentersAdminService,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates(
      'decabill.cost_centers',
      tenantId,
      COST_CENTER_STATES,
      await this.costCentersAdminService.countByState(tenantId),
      'state',
    );
  }
}
