import { Injectable } from '@nestjs/common';

import type { ProfileTrustScoreResponseDto } from '../dto/customer-trust-score.dto';
import type {
  CustomerProfileOverviewDto,
  EmployeeProfileOverviewDto,
  PaginatedEmployeeTimeEntriesDto,
  ProfileTrustSnapshotDto,
  SupplierProfileOverviewDto,
} from '../dto/profile-overview.dto';
import { AccountSecurityRepository } from '../repositories/account-security.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { EmployeeActivityRepository } from '../repositories/employee-activity.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { ProfileOverviewRepository } from '../repositories/profile-overview.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { CustomerTrustScoreService } from '../trust-score/customer-trust-score.service';
import { EmployeeTrustScoreService } from '../trust-score/employee-trust-score.service';
import type { TrustScoreSnapshot } from '../trust-score/profile-trust-score.base';
import { SupplierTrustScoreService } from '../trust-score/supplier-trust-score.service';
import type { ProfileTrustScoreSummary } from '../trust-score/trust-score.types';

function snapshot(profile: TrustScoreSnapshot): ProfileTrustSnapshotDto {
  return {
    score: profile.trustScore ?? null,
    level: profile.trustLevel ?? null,
    updatedAt: profile.trustScoreUpdatedAt ?? null,
  };
}

function trustResponse(
  profileId: string,
  userId: string | null,
  summary: ProfileTrustScoreSummary,
): ProfileTrustScoreResponseDto {
  return {
    profileId,
    userId,
    score: summary.score,
    level: summary.level,
    baseScore: summary.baseScore,
    factors: summary.factors,
    computedAt: summary.computedAt,
    sources: summary.sources,
  };
}

/**
 * Context of one profile for the admin detail pages: trust snapshot, linked account security state and the
 * counts behind the summary cards. Every lookup is tenant-scoped (profiles via their repositories, aggregates in
 * {@link ProfileOverviewRepository}).
 */
@Injectable()
export class ProfileOverviewService {
  constructor(
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    private readonly employeeProfilesRepository: EmployeeProfilesRepository,
    private readonly profileOverviewRepository: ProfileOverviewRepository,
    private readonly accountSecurityRepository: AccountSecurityRepository,
    private readonly customerTrustScoreService: CustomerTrustScoreService,
    private readonly supplierTrustScoreService: SupplierTrustScoreService,
    private readonly employeeTrustScoreService: EmployeeTrustScoreService,
    private readonly employeeActivityRepository: EmployeeActivityRepository,
  ) {}

  async employeeTimeEntries(
    profileId: string,
    params: { limit: number; offset: number; from?: Date; to?: Date },
  ): Promise<PaginatedEmployeeTimeEntriesDto> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(profileId);
    const { items, total } = await this.employeeActivityRepository.listTimeEntries(profile.userId, params);

    return { items, total, limit: params.limit, offset: params.offset };
  }

  /** `includeAccount: false` omits the account block (personal access tokens without `users:admin`). */
  async customerOverview(profileId: string, includeAccount = true): Promise<CustomerProfileOverviewDto> {
    const profile = await this.customerTrustScoreService.ensureFreshSnapshot(
      await this.customerProfilesRepository.findByIdOrThrow(profileId),
    );
    const [account, counts] = await Promise.all([
      includeAccount ? this.accountSecurityRepository.findByUserId(profile.userId) : Promise.resolve(undefined),
      this.profileOverviewRepository.customerCounts(profile.userId, profile.id),
    ]);

    return { profileId: profile.id, userId: profile.userId, trust: snapshot(profile), account, counts };
  }

  async supplierOverview(profileId: string): Promise<SupplierProfileOverviewDto> {
    const profile = await this.supplierTrustScoreService.ensureFreshSnapshot(
      await this.supplierProfilesRepository.findByIdOrThrow(profileId),
    );
    const counts = await this.profileOverviewRepository.supplierCounts(profile.id);

    return { profileId: profile.id, trust: snapshot(profile), counts };
  }

  async employeeOverview(profileId: string, includeAccount = true): Promise<EmployeeProfileOverviewDto> {
    const profile = await this.employeeTrustScoreService.ensureFreshSnapshot(
      await this.employeeProfilesRepository.findByIdOrThrow(profileId),
    );
    const [account, counts] = await Promise.all([
      includeAccount ? this.accountSecurityRepository.findByUserId(profile.userId) : Promise.resolve(undefined),
      this.profileOverviewRepository.employeeCounts(profile.userId, profile.id),
    ]);

    return { profileId: profile.id, userId: profile.userId, trust: snapshot(profile), account, counts };
  }

  async supplierTrustScore(profileId: string, recompute = false): Promise<ProfileTrustScoreResponseDto> {
    const profile = await this.supplierProfilesRepository.findByIdOrThrow(profileId);
    const summary = recompute
      ? await this.supplierTrustScoreService.recomputeForProfileId(profile.id)
      : await this.supplierTrustScoreService.getSummaryForProfileId(profile.id);

    return trustResponse(profile.id, null, summary);
  }

  async employeeTrustScore(profileId: string, recompute = false): Promise<ProfileTrustScoreResponseDto> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(profileId);
    const summary = recompute
      ? await this.employeeTrustScoreService.recomputeForProfileId(profile.id)
      : await this.employeeTrustScoreService.getSummaryForProfileId(profile.id);

    return trustResponse(profile.id, profile.userId, summary);
  }
}
