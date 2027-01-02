import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import {
  EVENTS,
  type EventsApi,
  PLANS,
  type PlansApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

/** Reports that Docker on a server could not be read or set up. */
@Injectable()
export class ContainerFailuresService {
  private readonly logger = new Logger(ContainerFailuresService.name);

  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(PLANS) private readonly plans: PlansApi,
    @Inject(EVENTS) private readonly publisher: EventsApi,
  ) {}

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    await this.publishCollectionFailed(subscriptionId, itemId, error);
  }

  async publishCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Container Manager collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
      const plan = await this.plans.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((a) => a.addon?.moduleKey === CONTAINER_MANAGER_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.publisher.publish(
        'addon.collection_failed',
        {
          subscriptionId,
          itemId,
          addonId: row.addon.id,
          addonKey: row.addon.key,
          addonName: row.addon.name,
          planId: plan.id,
          planName: plan.name,
          errorMessage: 'Unable to collect container information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      const publishMessage = publishError instanceof Error ? publishError.message : String(publishError);

      this.logger.warn(`Failed to publish container manager collection failure: ${publishMessage}`);
    }
  }
}
