import {
  SUPPLIER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { VatIdValidationStatus } from '@decabill/tax-currency-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { SupplierProfileEntity } from '../../entities/supplier-profile.entity';
import { SupplierProfilesRepository } from '../../repositories/supplier-profiles.repository';
import type { TrustScoreColumns } from '../../types/trust-score-columns.types';
import { isProfileComplete } from '../../utils/profile-fields.utils';
import { ProfileContributionsService } from '../profile-contributions.service';

import { ProfileTrustScoreBaseService } from './profile-trust-score-base.service';

const source = TrustFactorSource.SUPPLIER;

/** Suppliers have no account, so everything goes by the id of the profile. */
@Injectable()
export class SupplierTrustScoreService extends ProfileTrustScoreBaseService<SupplierProfileEntity> {
  protected readonly kind = 'supplier' as const;
  protected readonly logger = new Logger(SupplierTrustScoreService.name);

  constructor(
    private readonly profiles: SupplierProfilesRepository,
    contributions: ProfileContributionsService,
    @Inject(EVENTS) events: EventsApi,
  ) {
    super(contributions, events);
  }

  protected async getProfile(profileId: string): Promise<SupplierProfileEntity> {
    return await this.profiles.getById(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreColumns>): Promise<void> {
    await this.profiles.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject({ id }: SupplierProfileEntity): TrustScoreSubject {
    return { kind: this.kind, profileId: id, userId: null };
  }

  protected eventPayload({ supplierNumber }: SupplierProfileEntity): Record<string, unknown> {
    return { supplierNumber };
  }

  protected listOwnFactors(profile: SupplierProfileEntity): TrustScoreFactor[] {
    const factors: TrustScoreFactor[] = [];

    if (isProfileComplete(profile)) {
      factors.push({
        ...CONFIG.profileComplete,
        label: 'Complete supplier profile',
        description: 'The supplier profile contains the data required for booking and paying its invoices.',
        source,
      });
    }

    if (profile.vatIdValidationStatus === VatIdValidationStatus.VALID) {
      factors.push({
        ...CONFIG.vatIdValidated,
        label: 'VAT ID validated',
        description: 'The supplier VAT ID passed validation.',
        source,
      });
    } else if (profile.vatIdValidationStatus === VatIdValidationStatus.INVALID) {
      factors.push({
        ...CONFIG.vatIdInvalid,
        label: 'VAT ID invalid',
        description: 'The supplier VAT ID failed validation.',
        source,
      });
    }

    return factors;
  }
}
