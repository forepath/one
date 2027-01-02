import type {
  MetricRange,
  MetricSourceFilter,
  ServiceMeasurementsApi,
  ServiceMeterUsage,
  ServiceMetricsSource,
  SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import type { SubscriptionEntity } from '../entities/subscription.entity';
import { ServiceMetricsService } from '../metrics/service-metrics.service';
import { MeterBillingService } from '../services/meter-billing.service';

/**
 * Reads charts and usage for contributors. The services are looked up when they are needed: their module imports the
 * contributors, and the answers of providers are kept in the one instance there.
 */
@Injectable()
export class ServiceMeasurementsService implements ServiceMeasurementsApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  async readCharts(
    { subscriptionId, itemId }: { subscriptionId: string; itemId: string },
    range: MetricRange,
    wants?: MetricSourceFilter,
  ): Promise<ServiceMetricsSource[]> {
    const metrics = this.moduleRef.get(ServiceMetricsService, { strict: false });

    return (await metrics.getMetrics(subscriptionId, itemId, { asAdmin: true }, range, wants)).sources;
  }

  async readMeters(subscription: SubscriptionRecord): Promise<ServiceMeterUsage[]> {
    return await this.moduleRef
      .get(MeterBillingService, { strict: false })
      // Contributors only ever get records from our repositories
      .buildSubscriptionMeterSummaries({ subscription: subscription as SubscriptionEntity });
  }
}
