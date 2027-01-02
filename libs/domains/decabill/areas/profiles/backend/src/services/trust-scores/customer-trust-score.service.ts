import {
  CUSTOMER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  CustomerType,
  hasUsablePaymentMethod,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoresApi,
  type TrustScoreSubject,
  type TrustScoreSummary,
} from '@decabill/profiles-api';
import { VatIdValidationStatus } from '@decabill/tax-currency-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import type { TrustScoreColumns } from '../../types/trust-score-columns.types';
import { isProfileComplete } from '../../utils/profile-fields.utils';
import { ProfileContributionsService } from '../profile-contributions.service';

import { ProfileTrustScoreBaseService } from './profile-trust-score-base.service';

const source = TrustFactorSource.CUSTOMER;

@Injectable()
export class CustomerTrustScoreService
  extends ProfileTrustScoreBaseService<CustomerProfileEntity>
  implements TrustScoresApi
{
  protected readonly kind = 'customer' as const;
  protected readonly logger = new Logger(CustomerTrustScoreService.name);

  constructor(
    private readonly profiles: CustomerProfilesRepository,
    contributions: ProfileContributionsService,
    @Inject(EVENTS) events: EventsApi,
  ) {
    super(contributions, events);
  }

  /** `null` for accounts without a profile. */
  async recomputeForUser(userId: string): Promise<TrustScoreSummary<Date> | null> {
    const profile = await this.profiles.findByUserId(userId);

    return profile && (await this.recomputeProfile(profile)).summary;
  }

  triggerRecomputeForUser(userId: string): void {
    void this.recomputeForUser(userId).catch((error: unknown) => {
      this.logger.error(`Failed to recompute trust score for user ${userId}`, error);
    });
  }

  protected async getProfile(profileId: string): Promise<CustomerProfileEntity> {
    return await this.profiles.getById(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreColumns>): Promise<void> {
    await this.profiles.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject({ id, userId }: CustomerProfileEntity): TrustScoreSubject {
    return { kind: this.kind, profileId: id, userId };
  }

  protected eventPayload({ userId }: CustomerProfileEntity): Record<string, unknown> {
    return { userId };
  }

  protected listOwnFactors(profile: CustomerProfileEntity): TrustScoreFactor[] {
    const factors: TrustScoreFactor[] = [];

    if (isProfileComplete(profile)) {
      factors.push({
        ...CONFIG.profileComplete,
        label: 'Complete billing profile',
        description: 'The customer profile contains the billing data required for invoicing and ordering.',
        source,
      });
    }

    if (
      profile.customerType === CustomerType.BUSINESS &&
      profile.vatIdValidationStatus === VatIdValidationStatus.INVALID
    ) {
      factors.push({
        ...CONFIG.vatIdInvalid,
        label: 'VAT ID invalid',
        description: 'The VAT ID of the business customer failed validation.',
        source,
      });
    }

    if (profile.autoBillingEnabled && hasUsablePaymentMethod(profile)) {
      factors.push({
        ...CONFIG.autoBillingReady,
        label: 'Auto-billing ready',
        description: 'Auto-billing is enabled and a reusable payment method is on file.',
        source,
      });
    }

    return factors;
  }
}
