import type { NoticeTarget, NoticeTargets } from '@decabill/notifications-api';
import { Injectable } from '@nestjs/common';

import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';

/** Services that notices are about, until the subscriptions are an area of their own. */
@Injectable()
export class NoticeTargetsService implements NoticeTargets {
  constructor(
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
  ) {}

  async findTarget({
    subscriptionId,
    itemId,
  }: {
    subscriptionId?: string;
    itemId?: string;
  }): Promise<NoticeTarget | null> {
    if (itemId) {
      const item = subscriptionId
        ? await this.items.findByIdAndSubscriptionId(itemId, subscriptionId)
        : await this.items.findByIdWithRelations(itemId);

      if (!item) return null;

      const owner = item.subscription ?? (await this.subscriptions.findById(item.subscriptionId));

      return owner ? { subscriptionId: item.subscriptionId, itemId: item.id, ownerUserId: owner.userId } : null;
    }

    const subscription = subscriptionId ? await this.subscriptions.findById(subscriptionId) : null;

    return subscription ? { subscriptionId: subscription.id, ownerUserId: subscription.userId } : null;
  }
}
