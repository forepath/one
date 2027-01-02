import { OpenTelemetryModule } from '@forepath/shared/backend/util-otel';
import { BullMqOtelMetricsCollector } from '@forepath/shared/backend/util-otel/bullmq';
import { Module } from '@nestjs/common';

import { CONTROLLER_QUEUES } from '../queue/controller-queues';

export const agenstraOtelModule = OpenTelemetryModule.register({
  applicationId: 'agenstra-agent-controller',
  queueNames: CONTROLLER_QUEUES.map(({ name }) => name),
  extraProviders: [BullMqOtelMetricsCollector],
});

@Module({
  imports: [agenstraOtelModule],
  exports: [agenstraOtelModule],
})
export class AgenstraOtelModule {}
