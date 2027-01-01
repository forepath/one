import {
  AgenstraNotificationsModule,
  AgenstraSearchModule,
  AgenstraUpdatesModule,
  ClientsModule,
  ContextImportModule,
  CONTROLLER_JOBS,
  CONTROLLER_LEGACY_QUEUES,
  CONTROLLER_QUEUES,
  CONTROLLER_RETIRED_SCHEDULES,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { JobsModule, SharedQueueModule } from '@forepath/shared/backend';
import { forwardRef, Module } from '@nestjs/common';

@Module({
  imports: [
    SharedQueueModule.forRoot({
      queueNames: CONTROLLER_QUEUES.map(({ name }) => name),
      legacyQueueNames: CONTROLLER_LEGACY_QUEUES.map(({ name }) => name),
    }),
    JobsModule.register({
      queues: CONTROLLER_QUEUES,
      jobs: CONTROLLER_JOBS,
      imports: [
        AgenstraNotificationsModule,
        AgenstraUpdatesModule,
        AgenstraSearchModule,
        forwardRef(() => ClientsModule),
        forwardRef(() => ContextImportModule),
      ],
      legacyQueues: CONTROLLER_LEGACY_QUEUES,
      retiredSchedules: CONTROLLER_RETIRED_SCHEDULES,
    }),
  ],
})
export class ControllerQueueModule {}
