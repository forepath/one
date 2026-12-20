import { Injectable, Logger } from '@nestjs/common';

import type { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';

import { ProfileTrustScoreBase, type TrustScoreSnapshot } from './profile-trust-score.base';
import { TrustScoreProviderRegistry } from './trust-score-provider.registry';
import type { TrustScoreSubject } from './trust-score.types';

/** Supplier trust score (no account behind suppliers: providers evaluate by profile id). */
@Injectable()
export class SupplierTrustScoreService extends ProfileTrustScoreBase<SupplierProfileEntity> {
  protected readonly kind = 'supplier' as const;
  protected readonly logger = new Logger(SupplierTrustScoreService.name);

  constructor(
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    trustScoreProviderRegistry: TrustScoreProviderRegistry,
    billingNotificationPublisher: BillingNotificationPublisher,
  ) {
    super(trustScoreProviderRegistry, billingNotificationPublisher);
  }

  protected async findProfileByIdOrThrow(profileId: string): Promise<SupplierProfileEntity> {
    return await this.supplierProfilesRepository.findByIdOrThrow(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreSnapshot>): Promise<void> {
    await this.supplierProfilesRepository.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject(profile: SupplierProfileEntity): TrustScoreSubject {
    return { kind: 'supplier', profileId: profile.id, userId: null };
  }

  protected eventPayload(profile: SupplierProfileEntity): Record<string, unknown> {
    return { supplierNumber: profile.supplierNumber };
  }

  protected eventOwner(): string | null {
    return null;
  }
}
