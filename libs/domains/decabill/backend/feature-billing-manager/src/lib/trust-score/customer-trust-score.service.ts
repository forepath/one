import { Injectable, Logger } from '@nestjs/common';

import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

import { ProfileTrustScoreBase, type TrustScoreSnapshot } from './profile-trust-score.base';
import { TrustScoreProviderRegistry } from './trust-score-provider.registry';
import type { CustomerTrustScoreSummary, TrustScoreSubject } from './trust-score.types';

@Injectable()
export class CustomerTrustScoreService extends ProfileTrustScoreBase<CustomerProfileEntity> {
  protected readonly kind = 'customer' as const;
  protected readonly logger = new Logger(CustomerTrustScoreService.name);

  constructor(
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    trustScoreProviderRegistry: TrustScoreProviderRegistry,
    billingNotificationPublisher: BillingNotificationPublisher,
  ) {
    super(trustScoreProviderRegistry, billingNotificationPublisher);
  }

  async recomputeForUser(userId: string): Promise<CustomerTrustScoreSummary | null> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);

    if (!profile) {
      return null;
    }

    return (await this.recomputeProfile(profile)).summary;
  }

  triggerRecomputeForUser(userId: string): void {
    void this.recomputeForUser(userId).catch((error: unknown) => {
      this.logger.error(`Failed to recompute trust score for user ${userId}`, error);
    });
  }

  protected async findProfileByIdOrThrow(profileId: string): Promise<CustomerProfileEntity> {
    return await this.customerProfilesRepository.findByIdOrThrow(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreSnapshot>): Promise<void> {
    await this.customerProfilesRepository.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject(profile: CustomerProfileEntity): TrustScoreSubject {
    return { kind: 'customer', profileId: profile.id, userId: profile.userId };
  }

  protected eventPayload(profile: CustomerProfileEntity): Record<string, unknown> {
    return { userId: profile.userId };
  }

  protected eventOwner(profile: CustomerProfileEntity): string | null {
    return profile.userId;
  }
}
