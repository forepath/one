import { Injectable, Logger } from '@nestjs/common';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';

import { ProfileTrustScoreBase, type TrustScoreSnapshot } from './profile-trust-score.base';
import { TrustScoreProviderRegistry } from './trust-score-provider.registry';
import type { TrustScoreSubject } from './trust-score.types';

/** Employee trust score (account-linked like customers: providers evaluate by the employee's user id). */
@Injectable()
export class EmployeeTrustScoreService extends ProfileTrustScoreBase<EmployeeProfileEntity> {
  protected readonly kind = 'employee' as const;
  protected readonly logger = new Logger(EmployeeTrustScoreService.name);

  constructor(
    private readonly employeeProfilesRepository: EmployeeProfilesRepository,
    trustScoreProviderRegistry: TrustScoreProviderRegistry,
    billingNotificationPublisher: BillingNotificationPublisher,
  ) {
    super(trustScoreProviderRegistry, billingNotificationPublisher);
  }

  /** Recompute after a change attributed to an account (time entry, trip, licence check); no-op for non-employees. */
  triggerRecomputeForUser(userId: string | null | undefined): void {
    if (!userId) {
      return;
    }

    void this.employeeProfilesRepository
      .findByUserId(userId)
      .then((profile) => (profile ? this.recomputeProfile(profile) : null))
      .catch((error: unknown) => {
        this.logger.error(`Failed to recompute employee trust score for user ${userId}`, error);
      });
  }

  protected async findProfileByIdOrThrow(profileId: string): Promise<EmployeeProfileEntity> {
    return await this.employeeProfilesRepository.findByIdOrThrow(profileId);
  }

  protected async saveSnapshot(profileId: string, snapshot: Required<TrustScoreSnapshot>): Promise<void> {
    await this.employeeProfilesRepository.saveTrustScoreSnapshot(profileId, snapshot);
  }

  protected toSubject(profile: EmployeeProfileEntity): TrustScoreSubject {
    return { kind: 'employee', profileId: profile.id, userId: profile.userId };
  }

  protected eventPayload(profile: EmployeeProfileEntity): Record<string, unknown> {
    return { userId: profile.userId };
  }

  protected eventOwner(profile: EmployeeProfileEntity): string | null {
    return profile.userId;
  }
}
