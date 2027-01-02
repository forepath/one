import { Injectable } from '@nestjs/common';

import { CollectionCaseStatus } from '../../dunning/constants/collection.constants';
import { DunningStatus } from '../../dunning/constants/dunning.constants';
import { CollectionCasesRepository, DunningCasesRepository } from '../../dunning/repositories/dunning.repositories';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class DunningMetrics implements MetricsCollector {
  readonly area = 'dunning';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly dunningCasesRepository: DunningCasesRepository,
    private readonly collectionCasesRepository: CollectionCasesRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const { due, ...dunningCases } = await this.dunningCasesRepository.countByStatus(today);

    this.gauges.setStates('decabill.dunning.cases', tenantId, Object.values(DunningStatus), dunningCases);
    this.gauges.set('decabill.dunning.cases_due', due ?? 0, { tenant_id: tenantId });
    this.gauges.setStates(
      'decabill.collection.cases',
      tenantId,
      Object.values(CollectionCaseStatus),
      await this.collectionCasesRepository.countByStatus(),
    );
  }
}
