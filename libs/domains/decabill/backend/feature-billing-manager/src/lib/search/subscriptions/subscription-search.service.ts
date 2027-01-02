import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UserEntity } from '@forepath/identity/backend';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SubscriptionEntity } from '../../entities/subscription.entity';

import { mapSubscriptionToSearchDocument } from './subscriptions-search-document.utils';

@Injectable()
export class SubscriptionSearchService {
  private readonly logger = new Logger(SubscriptionSearchService.name);

  constructor(
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
    @InjectRepository(SubscriptionEntity) private readonly subscriptions: Repository<SubscriptionEntity>,
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
  ) {}

  /** Rebuilds the document of one subscription from the database (e.g. after a service was renamed). */
  scheduleSubscriptionRefresh(subscriptionId: string): void {
    if (!this.searchIndex.isEnabled()) return;

    void this.refreshSubscription(subscriptionId, getRequiredTenantId()).catch((error: unknown) => {
      this.logger.warn(`Search refresh failed for subscriptions/${subscriptionId}: ${(error as Error).message}`);
    });
  }

  private async refreshSubscription(subscriptionId: string, tenantId: string): Promise<void> {
    const subscription = await this.subscriptions.findOne({
      where: { id: subscriptionId },
      relations: { plan: true },
    });

    if (!subscription) return;

    const user = await this.users.findOne({ where: { id: subscription.userId, tenantId } });

    if (!user) return;

    await this.searchIndex.upsert(
      'subscriptions',
      mapSubscriptionToSearchDocument(subscription, tenantId, {
        planName: subscription.plan?.name,
        userEmail: user.email,
      }),
    );
  }
}
