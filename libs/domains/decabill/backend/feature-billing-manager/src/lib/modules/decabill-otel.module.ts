import { OpenTelemetryModule } from '@forepath/shared/backend/util-otel';
import { BullMqOtelMetricsCollector } from '@forepath/shared/backend/util-otel/bullmq';
import { Module } from '@nestjs/common';

import { BILLING_QUEUES } from '../queue/billing-queue.constants';

export const decabillOtelModule = OpenTelemetryModule.register({
  applicationId: 'decabill-billing-manager',
  queueNames: BILLING_QUEUES.map(({ name }) => name),
  extraProviders: [BullMqOtelMetricsCollector],
});

@Module({
  imports: [decabillOtelModule],
  exports: [decabillOtelModule],
})
export class DecabillOtelModule {}
