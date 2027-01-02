import {
  BILLING_JOBS,
  BILLING_LEGACY_QUEUES,
  BILLING_QUEUES,
  BILLING_RETIRED_SCHEDULES,
  BillingJobScope,
  BillingModule,
} from '@forepath/decabill/backend';
import { UserRole, UsersRoles } from '@forepath/identity/backend';
import { QueuesArea } from '@forepath/queues';
import { JOB_SCOPE, JobsModule, SharedQueueModule } from '@forepath/shared/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { DynamicModule, Module } from '@nestjs/common';

import { BillingQueuesAccess } from './billing-queues.access';
import { NodeAgentGroupsService } from './node-agent-groups.service';

@Module({})
export class BillingQueueModule {
  /** `registrations` bring jobs of their own. */
  static register(registrations?: Pick<RegistrationSet, 'queueJobs'>): DynamicModule {
    const billing = BillingModule.withContributors();
    const jobs = JobsModule.register({
      queues: BILLING_QUEUES,
      jobs: BILLING_JOBS,
      registeredJobs: registrations?.queueJobs,
      imports: [billing],
      scope: { provide: JOB_SCOPE, useClass: BillingJobScope },
      legacyQueues: BILLING_LEGACY_QUEUES,
      retiredSchedules: BILLING_RETIRED_SCHEDULES,
    });

    return {
      module: BillingQueueModule,
      imports: [
        SharedQueueModule.forRoot({
          queueNames: BILLING_QUEUES.map(({ name }) => name),
          legacyQueueNames: BILLING_LEGACY_QUEUES.map(({ name }) => name),
        }),
        jobs,
        QueuesArea.register({
          controllerPath: 'admin/billing/queues',
          decorators: [UsersRoles(UserRole.ADMIN)],
          access: BillingQueuesAccess,
          groups: NodeAgentGroupsService,
          imports: [jobs, billing],
        }),
        billing,
      ],
    };
  }
}
