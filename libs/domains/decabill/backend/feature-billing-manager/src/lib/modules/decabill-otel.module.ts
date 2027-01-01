import { OpenTelemetryModule } from '@forepath/shared/backend/util-otel';
import { BullMqOtelMetricsCollector } from '@forepath/shared/backend/util-otel/bullmq';
import { Module } from '@nestjs/common';

import { ALERT_DELIVERY_QUEUE_NAME } from '../contributors/alert-manager/constants/alert-manager.constants';
import { BILLING_QUEUE_NAME } from '../queue/billing-queue.constants';
import { CONTRIBUTOR_COLLECT_QUEUE_NAME } from '../services/contributor-collect.job-handler';

export const decabillOtelModule = OpenTelemetryModule.register({
  applicationId: 'decabill-billing-manager',
  queueNames: [BILLING_QUEUE_NAME, ALERT_DELIVERY_QUEUE_NAME, CONTRIBUTOR_COLLECT_QUEUE_NAME],
  extraProviders: [BullMqOtelMetricsCollector],
});

@Module({
  imports: [decabillOtelModule],
  exports: [decabillOtelModule],
})
export class DecabillOtelModule {}
