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

import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';

/** Reports that the add-on could not do its work on a server in the background. */
@Injectable()
export class NetworkManagerFailuresService {
  private readonly logger = new Logger(NetworkManagerFailuresService.name);

  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(PLANS) private readonly plans: PlansApi,
    @Inject(EVENTS) private readonly events: EventsApi,
  ) {}

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Network Manager collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
      const plan = await this.plans.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((candidate) => candidate.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.events.publish(
        'addon.collection_failed',
        {
          subscriptionId,
          itemId,
          addonId: row.addon.id,
          addonKey: row.addon.key,
          addonName: row.addon.name,
          planId: plan.id,
          planName: plan.name,
          errorMessage: 'Unable to collect network information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      this.logger.warn(
        `Failed to publish network manager collection failure: ${publishError instanceof Error ? publishError.message : String(publishError)}`,
      );
    }
  }
}
