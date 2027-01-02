import { Injectable } from '@nestjs/common';

import { SubscriptionStatus } from '../../entities/subscription.entity';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class SubscriptionsMetrics implements MetricsCollector {
  readonly area = 'subscriptions';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly subscriptionsRepository: SubscriptionsRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    const subscriptions = await this.subscriptionsRepository.countGroupedByStatus();

    this.gauges.set('decabill.subscriptions.active', subscriptions[SubscriptionStatus.ACTIVE] ?? 0, {
      tenant_id: tenantId,
    });
    this.gauges.setStates('decabill.subscriptions', tenantId, Object.values(SubscriptionStatus), subscriptions);
  }
}
