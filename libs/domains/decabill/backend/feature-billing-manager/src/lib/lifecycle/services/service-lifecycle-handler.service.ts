import { Injectable, type OnModuleInit } from '@nestjs/common';

import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  BILLING_FIRST_BASE_PRICE_CONFIG_KEY,
} from '../../catalog/constants/period-price.constants';
import { extractBillingBasePriceOverride } from '../../catalog/utils/period-price.utils';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { type SubscriptionEntity, SubscriptionStatus } from '../../entities/subscription.entity';
import { SubscriptionsEventsService } from '../../notifications/subscriptions/subscriptions-events.service';
import { OpenPositionsRepository } from '../../repositories/open-positions.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { SubscriptionTeardownService } from '../../services/subscription-teardown.service';
import type { ServiceLifecycleEventEntity } from '../entities/service-lifecycle-event.entity';

import { ServiceLifecycleEventsService } from './service-lifecycle-events.service';

/** Turns the facts of add-on modules into subscription state and prices; every step can be repeated. */
@Injectable()
export class ServiceLifecycleHandlerService implements OnModuleInit {
  constructor(
    private readonly events: ServiceLifecycleEventsService,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
    private readonly plans: ServicePlansRepository,
    private readonly openPositions: OpenPositionsRepository,
    private readonly teardown: SubscriptionTeardownService,
    private readonly notifications: SubscriptionsEventsService,
  ) {}

  onModuleInit(): void {
    this.events.setHandler((event) => this.handle(event));
  }

  async handle(event: ServiceLifecycleEventEntity): Promise<void> {
    const item = await this.items.findByIdWithRelations(event.subscriptionItemId);
    const subscription = item?.subscription;

    // Nothing left to change once the subscription ended.
    if (!item || !subscription || subscription.status === SubscriptionStatus.CANCELED) {
      return;
    }

    switch (event.type) {
      case 'ready':
        return await this.ready(subscription, item, event.payload.reference);
      case 'failed':
        return await this.failed(subscription, item, event.payload.message);
      case 'retrying':
        if (item.provisioningStatus === ProvisioningStatus.FAILED) {
          await this.items.updateProvisioningStatus(item.id, 'pending');
        }

        return;
      case 'renewed':
        return await this.renewed(subscription, item, event.payload.regularPrice);
      case 'ended_elsewhere':
        // Paid in advance: nothing is charged afterwards and nothing is refunded.
        return await this.teardown.teardownImmediate(subscription.id, { skipOpenPosition: true });
    }
  }

  private async ready(
    subscription: SubscriptionEntity,
    item: SubscriptionItemEntity,
    reference: string | undefined,
  ): Promise<void> {
    if (item.provisioningStatus === ProvisioningStatus.ACTIVE) {
      return;
    }

    if (reference && reference !== item.providerReference) {
      await this.items.updateProviderReference(item.id, reference);
    }

    await this.items.updateProvisioningStatus(item.id, 'active');
    this.notifications.publishSubscriptionProvisioned({
      subscription,
      plan: await this.plans.findByIdOrThrow(subscription.planId),
      itemId: item.id,
      hostname: reference ?? null,
      service: null,
      providerReference: reference ?? null,
      osImage: null,
    });
  }

  private async failed(
    subscription: SubscriptionEntity,
    item: SubscriptionItemEntity,
    message: string | undefined,
  ): Promise<void> {
    if (item.provisioningStatus !== ProvisioningStatus.PENDING) {
      return;
    }

    await this.items.updateProvisioningStatus(item.id, 'failed');
    this.notifications.publishSubscriptionProvisionFailed({
      subscription,
      itemId: item.id,
      errorMessage: message ?? 'The provider refused the order',
    });
  }

  /** The new cost applies from the next period: a running period that waits for its invoice keeps its price. */
  private async renewed(
    subscription: SubscriptionEntity,
    item: SubscriptionItemEntity,
    regularPrice: number | undefined,
  ): Promise<void> {
    const current = extractBillingBasePriceOverride(item.configSnapshot);

    // Without a stored base the plan's own price applies.
    if (regularPrice === undefined || current === undefined || current === regularPrice) {
      return;
    }

    if ((await this.openPositions.findUnbilledPeriodCharges(subscription.id)).length > 0) {
      throw new Error('the running period is not invoiced yet');
    }

    const config = { ...item.configSnapshot, [BILLING_BASE_PRICE_CONFIG_KEY]: regularPrice };

    delete (config as Record<string, unknown>)[BILLING_FIRST_BASE_PRICE_CONFIG_KEY];
    await this.items.updateConfigSnapshot(item.id, config);
  }
}
