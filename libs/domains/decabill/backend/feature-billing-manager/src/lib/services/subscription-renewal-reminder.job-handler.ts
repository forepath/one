import { EmailService } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { SubscriptionsEmailsService } from '../notifications/subscriptions/subscriptions-emails.service';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';

export interface RenewalReminderUnitPayload {
  subscriptionId: string;
  periodKey: string;
}

@Injectable()
export class SubscriptionRenewalReminderJobHandler {
  private readonly logger = new Logger(SubscriptionRenewalReminderJobHandler.name);
  private readonly reminderDays = parseInt(process.env.REMINDER_DAYS ?? '3', 10);
  private readonly batchSize = parseInt(process.env.REMINDER_SCHEDULER_BATCH_SIZE ?? '100', 10);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly emailService: EmailService,
    private readonly billingEmailPublisher: SubscriptionsEmailsService,
  ) {}

  isEmailEnabled(): boolean {
    return this.emailService.isEnabled();
  }

  async findUpcomingReminderUnits(): Promise<RenewalReminderUnitPayload[]> {
    const now = new Date();
    const upcomingSubscriptions = await this.subscriptionsRepository.findUpcomingRenewals(
      this.reminderDays,
      now,
      this.batchSize,
    );

    return upcomingSubscriptions.map((subscription) => ({
      subscriptionId: subscription.id,
      periodKey: `${subscription.id}:${subscription.currentPeriodEnd?.getTime() ?? 'none'}`,
    }));
  }

  async processReminder(payload: RenewalReminderUnitPayload): Promise<void> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(payload.subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    // Recipient: contracts route, profile email, account email (custom notification routing). The publisher formats
    // the dates in the customer's language ("soon" when the next billing date is unknown).
    const queued = await this.billingEmailPublisher.publishRenewalReminder(
      subscription,
      plan.name,
      subscription.nextBillingAt ?? null,
      {
        billInAdvance: plan.billInAdvance === true,
        ...(subscription.currentPeriodEnd ? { periodEndDate: subscription.currentPeriodEnd } : {}),
      },
    );

    if (!queued) {
      return;
    }

    this.logger.log(`Enqueued renewal reminder for subscription ${subscription.id} to user ${subscription.userId}`);
  }
}
