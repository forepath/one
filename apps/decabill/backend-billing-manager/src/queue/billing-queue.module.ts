import {
  BILLING_JOBS,
  BILLING_LEGACY_QUEUES,
  BILLING_QUEUES,
  BILLING_RETIRED_SCHEDULES,
  BillingJobScope,
  BillingModule,
} from '@forepath/decabill/backend';
import { JOB_SCOPE, JobsModule, SharedQueueModule } from '@forepath/shared/backend';
import { DynamicModule, Module } from '@nestjs/common';

@Module({})
export class BillingQueueModule {
  static register(): DynamicModule {
    const billing = BillingModule.withContributors();

    return {
      module: BillingQueueModule,
      imports: [
        SharedQueueModule.forRoot({
          queueNames: BILLING_QUEUES.map(({ name }) => name),
          legacyQueueNames: BILLING_LEGACY_QUEUES.map(({ name }) => name),
        }),
        JobsModule.register({
          queues: BILLING_QUEUES,
          jobs: BILLING_JOBS,
          imports: [billing],
          scope: { provide: JOB_SCOPE, useClass: BillingJobScope },
          legacyQueues: BILLING_LEGACY_QUEUES,
          retiredSchedules: BILLING_RETIRED_SCHEDULES,
        }),
        billing,
      ],
    };
  }
}
