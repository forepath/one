import { ALERT_DELIVERY_QUEUE_NAME, BillingModule, CONTRIBUTOR_COLLECT_QUEUE_NAME } from '@forepath/decabill/backend';
import { SharedQueueModule, shouldRegisterRepeatableJobs, shouldRunQueueWorkers } from '@forepath/shared/backend';
import { DynamicModule, Module } from '@nestjs/common';

import { BillingQueueRegistrarService } from './billing-queue-registrar.service';
import { BILLING_QUEUE_NAME } from './job-registry';
import { AlertDeliveryProcessor } from './processors/alert-delivery.processor';
import { BillingJobsProcessor } from './processors/billing-jobs.processor';
import { ContributorCollectProcessor } from './processors/contributor-collect.processor';

@Module({})
export class BillingQueueModule {
  static register(): DynamicModule {
    return {
      module: BillingQueueModule,
      imports: [
        SharedQueueModule.forRoot({
          queueNames: [BILLING_QUEUE_NAME, ALERT_DELIVERY_QUEUE_NAME, CONTRIBUTOR_COLLECT_QUEUE_NAME],
        }),
        BillingModule.withContributors(),
      ],
      providers: [
        ...(shouldRunQueueWorkers() ? [BillingJobsProcessor, AlertDeliveryProcessor, ContributorCollectProcessor] : []),
        ...(shouldRegisterRepeatableJobs() ? [BillingQueueRegistrarService] : []),
      ],
    };
  }
}
