import type {
  AdminCustomerProfileDetail,
  AdminCustomerProfileListItem,
  CustomerProfileResponse,
  ProfilePage,
  ProfileTrustScore,
} from '@decabill/profiles-api';
import { USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { CreateAdminCustomerProfileDto } from '../dto/admin-customer-profile.dto';
import type { CustomerProfileDto } from '../dto/customer-profile.dto';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import {
  assertCustomDataKey,
  type CustomData,
  normalizeCustomData,
  withChangedCustomData,
  withCustomData,
  withoutCustomData,
} from '../utils/custom-data.utils';
import { mapCustomerProfileToSearchDocument } from '../utils/customers-search-document.utils';
import { toProfileTrustScore } from '../utils/trust-score.utils';

import { CustomerCurrencyService } from './customer-currency.service';
import { CustomerProfileAnswersService } from './customer-profile-answers.service';
import { CustomerProfilesService } from './customer-profiles.service';
import { ProfileContributionsService } from './profile-contributions.service';
import { ProfileEventsService } from './profile-events.service';
import { CustomerTrustScoreService } from './trust-scores/customer-trust-score.service';

@Injectable()
export class CustomerProfilesAdminService {
  constructor(
    private readonly repository: CustomerProfilesRepository,
    private readonly profiles: CustomerProfilesService,
    private readonly answers: CustomerProfileAnswersService,
    private readonly currencies: CustomerCurrencyService,
    private readonly trustScores: CustomerTrustScoreService,
    private readonly contributions: ProfileContributionsService,
    private readonly events: ProfileEventsService,
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<ProfilePage<AdminCustomerProfileListItem<Date>>> {
    const { items, total } = await this.repository.listPage(limit, offset, search);
    const profiles = await Promise.all(items.map((profile) => this.trustScores.ensureFreshSnapshot(profile)));
    const emails = new Map(
      await Promise.all(
        [...new Set(items.map(({ userId }) => userId))].map(
          async (userId) => [userId, (await this.users.findByIdForTenant(userId))?.email || undefined] as const,
        ),
      ),
    );

    return {
      items: profiles.map((profile) => this.answers.toListItem(profile, emails.get(profile.userId))),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.answers.toDetail(await this.trustScores.ensureFreshSnapshot(await this.repository.getById(id)));
  }

  /** The same rule as for customers: only while nothing is open (409). `null` is the default of the tenant. */
  async changeCurrency(id: string, currency: string | null): Promise<AdminCustomerProfileDetail<Date>> {
    const { userId } = await this.repository.getById(id);

    await this.currencies.change(userId, currency);

    return await this.getById(id);
  }

  async getTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const profile = await this.repository.getById(id);

    return toProfileTrustScore(profile, await this.trustScores.getSummaryForProfileId(id));
  }

  async recomputeTrustScore(id: string): Promise<ProfileTrustScore<Date>> {
    const profile = await this.repository.getById(id);

    return toProfileTrustScore(profile, await this.trustScores.recomputeForProfileId(id));
  }

  async create({ userId, ...fields }: CreateAdminCustomerProfileDto): Promise<CustomerProfileResponse<Date>> {
    if (!(await this.users.findByIdForTenant(userId))) throw new NotFoundException('User not found');

    if (await this.repository.findByUserId(userId)) {
      throw new BadRequestException('Customer profile already exists for user');
    }

    return this.indexAndAnswer(await this.profiles.upsert(userId, fields));
  }

  async update(id: string, dto: CustomerProfileDto): Promise<CustomerProfileResponse<Date>> {
    const { userId } = await this.repository.getById(id);

    return this.indexAndAnswer(await this.profiles.upsert(userId, dto));
  }

  async delete(id: string): Promise<void> {
    const profile = await this.repository.getById(id);

    await this.contributions.assertDeletable({ kind: 'customer', profileId: id, userId: profile.userId });
    await this.repository.delete(id);
    this.searchIndex.scheduleDelete('customer-profiles', id);
    this.events.publishCustomer('deleted', profile);
  }

  async addCustomData(id: string, key: string, value: string): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'added', (stored) => withCustomData(stored, key, value));
  }

  async updateCustomData(id: string, key: string, value: string): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'updated', (stored) => withChangedCustomData(stored, key, value));
  }

  async deleteCustomData(id: string, key: string): Promise<AdminCustomerProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'deleted', (stored) => withoutCustomData(stored, key));
  }

  async markVatIdValidated(id: string): Promise<CustomerProfileResponse<Date>> {
    return this.answers.toProfile(await this.profiles.confirmVatId(id));
  }

  async revalidateVatId(id: string): Promise<CustomerProfileResponse<Date>> {
    const { userId } = await this.repository.getById(id);

    return this.answers.toProfile(await this.profiles.revalidateVatId(userId));
  }

  private indexAndAnswer(profile: CustomerProfileEntity): CustomerProfileResponse<Date> {
    this.searchIndex.scheduleUpsert(
      'customer-profiles',
      mapCustomerProfileToSearchDocument(profile, getRequiredTenantId()),
    );

    return this.answers.toProfile(profile);
  }

  private async changeCustomData(
    id: string,
    key: string,
    change: 'added' | 'updated' | 'deleted',
    apply: (stored: CustomData) => CustomData,
  ): Promise<AdminCustomerProfileDetail<Date>> {
    assertCustomDataKey(key);

    const profile = await this.repository.getById(id);
    const customData = apply(normalizeCustomData(profile.customData));
    const updated = await this.repository.update(id, { customData });

    this.events.publishCustomData('customer', change, updated, key);

    return await this.answers.toDetail(updated);
  }
}
