import {
  isLiveAccessibleSubscriptionStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SubscriptionStatus,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { DomainEntity } from '../entities/domain.entity';
import type { DomainContractState } from '../types/domain-services.types';

/** The subscription that a domain belongs to. */
@Injectable()
export class DomainContractsService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly items: ServicesApi,
  ) {}

  async contractOf(domain: DomainEntity): Promise<DomainContractState> {
    const [subscription, item] = await Promise.all([
      this.subscriptions.findById(domain.subscriptionId),
      this.items.findByIdWithRelations(domain.subscriptionItemId),
    ]);
    const running =
      !!subscription &&
      !domain.contractEndedAt &&
      isLiveAccessibleSubscriptionStatus(subscription.status) &&
      ![SubscriptionStatus.PENDING_WITHDRAWAL, SubscriptionStatus.PENDING_INSTANT_CANCEL].includes(subscription.status);

    return {
      running,
      endsAt: subscription?.cancelEffectiveAt ?? null,
      suspended: !!item?.suspendedAt,
      // Staff has to confirm the order first.
      unconfirmed: subscription?.status === SubscriptionStatus.PENDING_CONFIRMATION,
    };
  }
}
