import { Injectable } from '@nestjs/common';

import { PromotionsRepository } from '../../repositories/promotions.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class PromotionsMetrics implements MetricsCollector {
  readonly area = 'promotions';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly promotionsRepository: PromotionsRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.set('decabill.promotions.active', await this.promotionsRepository.countActive(), {
      tenant_id: tenantId,
    });
  }
}
