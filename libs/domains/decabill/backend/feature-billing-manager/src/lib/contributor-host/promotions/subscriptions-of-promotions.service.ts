import type { SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { planPricingViewFor } from '../../catalog/utils/customer-cloud-pricing.utils';
import type { PromotionSubscriptionsApi } from '../../promotions/types/promotion-subscriptions.types';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { PricingService } from '../../services/pricing.service';
import { SubscriptionChargePeriodService } from '../../services/subscription-charge-period.service';
import { subscriptionPlan } from '../../utils/plan-commercial-pricing.utils';

/** Tells the area promotions about subscriptions. Goes with the area subscriptions. */
@Injectable()
export class SubscriptionsOfPromotionsService implements PromotionSubscriptionsApi {
  constructor(
    private readonly subscriptions: SubscriptionsRepository,
    private readonly plans: ServicePlansRepository,
    private readonly pricing: PricingService,
    private readonly chargePeriods: SubscriptionChargePeriodService,
  ) {}

  async findById(id: string): Promise<SubscriptionRecord | null> {
    return await this.subscriptions.findById(id);
  }

  async findByIdOrThrow(id: string): Promise<SubscriptionRecord> {
    return await this.subscriptions.findByIdOrThrow(id);
  }

  async findOpenChargePeriod(subscriptionId: string, planId: string): Promise<{ start: Date; end: Date } | null> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
    const plan = planPricingViewFor(
      subscriptionPlan(await this.plans.findByIdOrThrow(planId), subscription),
      subscription.priceVariant,
    );
    const { totalPrice } = this.pricing.calculate(plan);
    const period = await this.chargePeriods.resolveChargePeriod(subscription, plan, totalPrice, { until: new Date() });

    return period && { start: period.periodStart, end: period.periodEnd };
  }
}
