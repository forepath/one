import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { openPositionCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import { type SubscriptionEntity, SubscriptionStatus } from '../entities/subscription.entity';
import { SubscriptionsEventsService } from '../notifications/subscriptions/subscriptions-events.service';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { customerLineLanguage, lineText } from '../utils/line-text.util';

import { BillingScheduleService } from './billing-schedule.service';
import { MeterBillingService } from './meter-billing.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';

/** Overdue periods recorded at once; the next tick continues (hourly plans after a long outage). */
const MAX_PERIODS_PER_TICK = 500;

@Injectable()
export class SubscriptionPeriodChargeService {
  private readonly logger = new Logger(SubscriptionPeriodChargeService.name);

  constructor(
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly billingScheduleService: BillingScheduleService,
    private readonly billingNotificationPublisher: SubscriptionsEventsService,
    private readonly meterBillingService: MeterBillingService,
    private readonly chargePeriods: SubscriptionChargePeriodService,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
  ) {}

  /**
   * Records the charge of a period without advancing the schedule. Used for the initial advance charge at subscribe /
   * confirmation / backorder fulfillment.
   */
  async recordOpenPositionForPeriod(
    subscription: SubscriptionEntity,
    plan: Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'>,
    billUntil: Date,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<void> {
    await this.createPosition(subscription, periodStart, billUntil);
    await this.publishPeriodCharged(subscription, plan, billUntil, periodStart, periodEnd);
    this.logger.log(`Recorded open position for subscription ${subscription.id} until ${billUntil.toISOString()}`);
  }

  /**
   * Due billing tick: records every period that is due and advances the schedule from period end to period end, so a
   * late tick neither skips nor shifts a period.
   *
   * Arrear: the period that just ended. Advance: the coming period. The charge starts where the last one ended, which
   * also covers plans switched between the two. Periods that wait for the customer's billing day share one position.
   */
  async processDueBilling(subscription: SubscriptionEntity, plan: ServicePlanEntity): Promise<SubscriptionEntity> {
    // One-time plans are charged once at activation; a stray due tick must never bill them again.
    if (plan.billingIntervalType === BillingIntervalType.ONCE) {
      return await this.subscriptionsRepository.update(subscription.id, {
        nextBillingAt: null as unknown as undefined,
      });
    }

    const now = new Date();
    const billInAdvance = plan.billInAdvance === true;
    let chargedUntil = await this.chargePeriods.nextChargeStart(subscription);
    let current = subscription;
    let due = subscription.nextBillingAt ?? now;

    if (due > now) {
      return subscription;
    }

    for (let index = 0; index < MAX_PERIODS_PER_TICK && due <= now; index += 1) {
      const next = this.billingScheduleService.calculateSchedule(
        plan.billingIntervalType,
        plan.billingIntervalValue,
        plan.billingDayOfMonth,
        due,
      );
      const billUntil = billInAdvance ? next.currentPeriodEnd : due;

      // Already recorded: the last tick stopped before it could advance the schedule.
      if (billUntil > chargedUntil) {
        await this.addToOpenPosition(current, chargedUntil, billUntil);
        await this.publishPeriodCharged(current, plan, billUntil, chargedUntil, billUntil);
        chargedUntil = billUntil;
      }

      current = await this.subscriptionsRepository.update(subscription.id, {
        currentPeriodStart: next.currentPeriodStart,
        currentPeriodEnd: next.currentPeriodEnd,
        nextBillingAt: next.nextBillingAt ?? undefined,
        // Cancelled while this period was paid at the provider already: it is the last one.
        ...(current.cancelEffectiveAt && current.cancelEffectiveAt <= next.currentPeriodEnd
          ? { status: SubscriptionStatus.PENDING_CANCEL }
          : {}),
      });
      due = next.currentPeriodEnd;
    }

    this.billingNotificationPublisher.publishSubscription('subscription.updated', current, plan);
    this.logger.log(`Billed subscription ${subscription.id}, next billing at ${due.toISOString()}`);

    return current;
  }

  /** Extends the position that waits for its invoice, or records a new one. */
  private async addToOpenPosition(subscription: SubscriptionEntity, from: Date, billUntil: Date): Promise<void> {
    const waiting = (await this.openPositionsRepository.findUnbilledPeriodCharges(subscription.id)).find(
      (position) => position.billUntil.getTime() === from.getTime(),
    );

    if (!waiting || !(await this.openPositionsRepository.extendUnbilled(waiting.id, from, billUntil))) {
      await this.createPosition(subscription, from, billUntil);
    }
  }

  private async createPosition(subscription: SubscriptionEntity, billFrom: Date, billUntil: Date): Promise<void> {
    await this.openPositionsRepository.create({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      description: await this.positionDescription(subscription),
      billFrom,
      billUntil,
      skipIfNoBillableAmount: true,
      ...openPositionCurrency(subscription.currency),
    });
  }

  private async publishPeriodCharged(
    subscription: SubscriptionEntity,
    plan: Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'>,
    billUntil: Date,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<void> {
    this.billingNotificationPublisher.publishPeriodCharged(
      subscription,
      plan,
      billUntil,
      periodStart,
      periodEnd,
      await this.resolveMeterCharges(subscription, plan, periodStart, periodEnd),
    );
  }

  /** Open position text, printed on the customer's next invoice: in the customer's language. */
  private async positionDescription(subscription: Pick<SubscriptionEntity, 'number' | 'userId'>): Promise<string> {
    const language = await customerLineLanguage(this.languages, subscription.userId);

    return lineText(language, 'subscriptionNumbered', { number: subscription.number });
  }

  private async resolveMeterCharges(
    subscription: SubscriptionEntity,
    plan: Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'> & Partial<ServicePlanEntity>,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<Array<Record<string, unknown>>> {
    if (plan.billInAdvance === true) {
      return [];
    }

    const lines = await this.meterBillingService.buildMeterChargeLines({
      subscription,
      plan: plan as ServicePlanEntity,
      periodStart,
      periodEnd,
    });

    return lines.map((line) => ({
      meterId: line.meterId,
      attachmentType: line.attachmentType,
      addonId: line.addonId ?? null,
      description: line.description,
      aggregatedValue: line.aggregatedValue,
      billableValue: line.billableValue,
      effectiveIncludedUsage: line.effectiveIncludedUsage,
      effectiveUnitPriceNet: line.effectiveUnitPriceNet,
      unitPriceNet: line.unitPriceNet,
    }));
  }
}
