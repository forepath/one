import {
  EMPLOYEE_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { EmployeeProfileEntity } from '../../entities/employee-profile.entity';
import { EmployeeProfilesRepository } from '../../repositories/employee-profiles.repository';
import type { TrustScoreColumns } from '../../types/trust-score-columns.types';
import { isProfileComplete } from '../../utils/profile-fields.utils';
import { ProfileContributionsService } from '../profile-contributions.service';

import { ProfileTrustScoreBaseService } from './profile-trust-score-base.service';

const source = TrustFactorSource.EMPLOYEE;

@Injectable()
export class EmployeeTrustScoreService extends ProfileTrustScoreBaseService<EmployeeProfileEntity> {
  protected readonly kind = 'employee' as const;
  protected readonly logger = new Logger(EmployeeTrustScoreService.name);

  constructor(
    private readonly profiles: EmployeeProfilesRepository,
    contributions: ProfileContributionsService,
    @Inject(EVENTS) events: EventsApi,
  ) {
    super(contributions, events);
  }

  /** After something that an account did. Nothing happens for accounts without an employee. */
  triggerRecomputeForUser(userId: string | null | undefined): void {
    if (!userId) return;

    void this.profiles
      .findByUserId(userId)
      .then((profile) => (profile ? this.recomputeProfile(profile) : null))
      .catch((error: unknown) => {
        this.logger.error(`Failed to recompute employee trust score for user ${userId}`, error);
      });
  }

  protected async getProfile(profileId: string): Promise<EmployeeProfileEntity> {
    return await this.profiles.getById(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreColumns>): Promise<void> {
    await this.profiles.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject({ id, userId }: EmployeeProfileEntity): TrustScoreSubject {
    return { kind: this.kind, profileId: id, userId };
  }

  protected eventPayload({ userId }: EmployeeProfileEntity): Record<string, unknown> {
    return { userId };
  }

  protected listOwnFactors(profile: EmployeeProfileEntity): TrustScoreFactor[] {
    const factors: TrustScoreFactor[] = [];

    if (isProfileComplete(profile)) {
      factors.push({
        ...CONFIG.profileComplete,
        label: 'Complete employee profile',
        description: 'Name, address and email of the employee are on file.',
        source,
      });
    }

    if (profile.hourlyCostRateNet != null && Number(profile.hourlyCostRateNet) > 0) {
      factors.push({
        ...CONFIG.hourlyRateSet,
        label: 'Internal hourly rate set',
        description: 'Project costs of the employee can be valued.',
        source,
      });
    }

    return factors;
  }
}
