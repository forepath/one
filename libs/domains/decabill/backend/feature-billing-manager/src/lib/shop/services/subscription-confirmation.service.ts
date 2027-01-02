import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { Inject, ConflictException, Injectable, Optional } from '@nestjs/common';

import { SubscriptionStatus, type SubscriptionEntity } from '../../entities/subscription.entity';
import { SubscriptionsEventsService } from '../../notifications/subscriptions/subscriptions-events.service';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { BillingScheduleService, scheduleColumns } from '../../services/billing-schedule.service';
import { SubscriptionPeriodChargeService } from '../../services/subscription-period-charge.service';
import { SubscriptionSetupFeeService } from '../../services/subscription-setup-fee.service';
import { SubscriptionService } from '../../services/subscription.service';

import { SubscriptionShopService } from './subscription-shop.service';

/**
 * Administrator decision on plan orders that wait for confirmation (`order_handling = confirmation`). Confirming
 * starts the subscription as if it had just been ordered: the schedule starts now, the advance charge is recorded,
 * provisioning is picked up by the provisioning job and the plan's one-time / lending requests are raised.
 */
@Injectable()
export class SubscriptionConfirmationService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly billingScheduleService: BillingScheduleService,
    private readonly periodCharges: SubscriptionPeriodChargeService,
    private readonly subscriptionService: SubscriptionService,
    private readonly subscriptionShop: SubscriptionShopService,
    private readonly notifications: SubscriptionsEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly subscriptionItems: SubscriptionItemsRepository,
    @Optional() private readonly setupFees?: SubscriptionSetupFeeService,
  ) {}

  async confirm(subscriptionId: string, adminUserId?: string): Promise<SubscriptionEntity> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

    if (subscription.status !== SubscriptionStatus.PENDING_CONFIRMATION) {
      throw new ConflictException('Only orders that wait for confirmation can be confirmed');
    }

    const schedule = this.billingScheduleService.calculateSchedule(
      plan.billingIntervalType,
      plan.billingIntervalValue,
      plan.billingDayOfMonth,
    );
    // Under the reservation lock: the pending subscription's articles stay reserved until its requests exist.
    const confirmed = await this.subscriptionShop.withReservationLock(async () => {
      const moved = await this.subscriptionsRepository.transitionStatus(
        subscriptionId,
        [SubscriptionStatus.PENDING_CONFIRMATION],
        {
          status: SubscriptionStatus.ACTIVE,
          ...scheduleColumns(schedule),
          confirmationDecidedAt: new Date(),
        },
      );

      if (!moved) {
        throw new ConflictException('The order was already decided');
      }

      const active = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

      // Billing-only items have nothing to provision: they start with the confirmation.
      for (const item of await this.subscriptionItems.findBySubscription(subscriptionId)) {
        if (!item.serviceTypeId && item.provisioningStatus === 'pending') {
          await this.subscriptionItems.updateProvisioningStatus(item.id, 'active');
        }
      }

      await this.subscriptionShop.onActivated(active, plan);

      return active;
    });

    if (plan.billInAdvance === true || schedule.oneTime) {
      await this.periodCharges.recordOpenPositionForPeriod(
        confirmed,
        plan,
        schedule.oneTime ? new Date() : schedule.currentPeriodEnd,
        schedule.currentPeriodStart,
        schedule.currentPeriodEnd,
      );
    }

    await this.setupFees?.record(confirmed);
    await this.auditLog.log({
      process: 'subscription.confirmed',
      level: 'info',
      message: `Subscription ${confirmed.number} confirmed`,
      userId: confirmed.userId,
      context: { subscriptionId, adminUserId: adminUserId ?? null },
    });
    this.notifications.publishSubscription('subscription.confirmed', confirmed, plan);

    return confirmed;
  }

  async decline(subscriptionId: string, adminUserId?: string, note?: string | null): Promise<SubscriptionEntity> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

    if (subscription.status !== SubscriptionStatus.PENDING_CONFIRMATION) {
      throw new ConflictException('Only orders that wait for confirmation can be declined');
    }

    const declined = await this.subscriptionService.cancelUnconfirmed(
      subscription,
      plan,
      note?.trim() || 'Declined by an administrator',
      'subscription.declined',
    );

    await this.auditLog.log({
      process: 'subscription.declined',
      level: 'info',
      message: `Subscription ${declined.number} declined`,
      userId: declined.userId,
      context: { subscriptionId, adminUserId: adminUserId ?? null, note: note ?? null },
    });

    return declined;
  }
}
