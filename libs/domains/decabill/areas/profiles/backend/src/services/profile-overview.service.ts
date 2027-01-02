import {
  ACCOUNT_SECURITY,
  type AccountSecurityApi,
  type CustomerProfileOverview,
  type EmployeeProfileOverview,
  type EmployeeTimeEntryFilter,
  type EmployeeTimeEntryPage,
  type ProfileTrustScore,
  type SupplierProfileOverview,
} from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

import { NO_CUSTOMER_COUNTS, NO_EMPLOYEE_COUNTS, NO_SUPPLIER_COUNTS } from '../constants/overview-counts.constants';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { CustomerReferencesRepository } from '../repositories/customer-references.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { toProfileTrustScore, toTrustSnapshot } from '../utils/trust-score.utils';

import { ProfileContributionsService } from './profile-contributions.service';
import { CustomerTrustScoreService } from './trust-scores/customer-trust-score.service';
import { EmployeeTrustScoreService } from './trust-scores/employee-trust-score.service';
import { SupplierTrustScoreService } from './trust-scores/supplier-trust-score.service';

/** What the detail pages show besides the profile. Counts come from the areas that have the records. */
@Injectable()
export class ProfileOverviewService {
  constructor(
    private readonly customers: CustomerProfilesRepository,
    private readonly suppliers: SupplierProfilesRepository,
    private readonly employees: EmployeeProfilesRepository,
    private readonly references: CustomerReferencesRepository,
    private readonly customerTrust: CustomerTrustScoreService,
    private readonly supplierTrust: SupplierTrustScoreService,
    private readonly employeeTrust: EmployeeTrustScoreService,
    private readonly contributions: ProfileContributionsService,
    @Inject(ACCOUNT_SECURITY) private readonly accounts: AccountSecurityApi,
  ) {}

  /** Access tokens that may not see accounts get none (`includeAccount`). */
  async getCustomerOverview(id: string, includeAccount = true): Promise<CustomerProfileOverview<Date>> {
    const profile = await this.customerTrust.ensureFreshSnapshot(await this.customers.getById(id));
    const { userId } = profile;
    const [account, counts, references] = await Promise.all([
      includeAccount ? this.accounts.findByUserId(userId) : undefined,
      this.contributions.countForCustomer({ userId, profileId: profile.id }),
      this.references.countOfCustomer(userId),
    ]);

    return {
      profileId: profile.id,
      userId,
      trust: toTrustSnapshot(profile),
      account,
      counts: { ...NO_CUSTOMER_COUNTS, ...counts, references },
    };
  }

  async getSupplierOverview(id: string): Promise<SupplierProfileOverview<Date>> {
    const profile = await this.supplierTrust.ensureFreshSnapshot(await this.suppliers.getById(id));
    const counts = await this.contributions.countForSupplier(profile.id);

    return {
      profileId: profile.id,
      trust: toTrustSnapshot(profile),
      counts: { ...NO_SUPPLIER_COUNTS, ...counts },
    };
  }

  async getEmployeeOverview(id: string, includeAccount = true): Promise<EmployeeProfileOverview<Date>> {
    const profile = await this.employeeTrust.ensureFreshSnapshot(await this.employees.getById(id));
    const { userId } = profile;
    const [account, counts] = await Promise.all([
      includeAccount ? this.accounts.findByUserId(userId) : undefined,
      this.contributions.countForEmployee({ userId, profileId: profile.id }),
    ]);

    return {
      profileId: profile.id,
      userId,
      trust: toTrustSnapshot(profile),
      account,
      counts: { ...NO_EMPLOYEE_COUNTS, ...counts },
    };
  }

  async listEmployeeTimeEntries(
    id: string,
    filter: EmployeeTimeEntryFilter<Date> & { limit: number; offset: number },
  ): Promise<EmployeeTimeEntryPage<Date>> {
    const { userId } = await this.employees.getById(id);
    const { items, total } = await this.contributions.listTimeEntries(userId, filter);

    return { items, total, limit: filter.limit, offset: filter.offset };
  }

  async getSupplierTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const { id: profileId } = await this.suppliers.getById(id);

    return toProfileTrustScore({ id: profileId }, await this.supplierTrust.getSummaryForProfileId(profileId));
  }

  async recomputeSupplierTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const { id: profileId } = await this.suppliers.getById(id);

    return toProfileTrustScore({ id: profileId }, await this.supplierTrust.recomputeForProfileId(profileId));
  }

  async getEmployeeTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const profile = await this.employees.getById(id);

    return toProfileTrustScore(profile, await this.employeeTrust.getSummaryForProfileId(profile.id));
  }

  async recomputeEmployeeTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const profile = await this.employees.getById(id);

    return toProfileTrustScore(profile, await this.employeeTrust.recomputeForProfileId(profile.id));
  }
}
