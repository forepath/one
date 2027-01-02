import {
  ACCOUNT_NUMBERS,
  type AccountNumbersApi,
  type AdminSupplierProfileDetail,
  type AdminSupplierProfileListItem,
  type ProfilePage,
} from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

import type { CreateAdminSupplierProfileDto, SupplierProfileFieldsDto } from '../dto/admin-supplier-profile.dto';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import {
  assertCustomDataKey,
  type CustomData,
  normalizeCustomData,
  withChangedCustomData,
  withCustomData,
  withoutCustomData,
} from '../utils/custom-data.utils';
import { toSupplierDetail, toSupplierListItem } from '../utils/supplier-profile-answers.utils';

import { ProfileContributionsService } from './profile-contributions.service';
import { ProfileEventsService } from './profile-events.service';
import { SupplierProfilesService } from './supplier-profiles.service';
import { SupplierTrustScoreService } from './trust-scores/supplier-trust-score.service';

@Injectable()
export class SupplierProfilesAdminService {
  constructor(
    private readonly repository: SupplierProfilesRepository,
    private readonly profiles: SupplierProfilesService,
    private readonly trustScores: SupplierTrustScoreService,
    private readonly contributions: ProfileContributionsService,
    private readonly events: ProfileEventsService,
    @Inject(ACCOUNT_NUMBERS) private readonly accountNumbers: AccountNumbersApi,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<ProfilePage<AdminSupplierProfileListItem<Date>>> {
    const { items, total } = await this.repository.listPage(limit, offset, search);
    const profiles = await Promise.all(items.map((profile) => this.trustScores.ensureFreshSnapshot(profile)));

    return { items: profiles.map(toSupplierListItem), total, limit, offset };
  }

  async getById(id: string): Promise<AdminSupplierProfileDetail<Date>> {
    const profile = await this.trustScores.ensureFreshSnapshot(await this.repository.getById(id));

    return toSupplierDetail(profile, await this.accountNumbers.findCreditorNumber(profile.id));
  }

  async create(dto: CreateAdminSupplierProfileDto): Promise<AdminSupplierProfileDetail<Date>> {
    const profile = await this.profiles.create(dto);

    this.events.publishSupplier('created', profile);

    return toSupplierDetail(profile, null);
  }

  async update(id: string, dto: SupplierProfileFieldsDto): Promise<AdminSupplierProfileDetail<Date>> {
    const profile = await this.profiles.update(id, dto);

    this.events.publishSupplier('updated', profile);

    return toSupplierDetail(profile, await this.accountNumbers.findCreditorNumber(profile.id));
  }

  async delete(id: string): Promise<void> {
    const profile = await this.repository.getById(id);

    await this.contributions.assertDeletable({ kind: 'supplier', profileId: profile.id, userId: null });
    await this.repository.delete(id);
    this.events.publishSupplier('deleted', profile);
  }

  async addCustomData(id: string, key: string, value: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'added', (stored) => withCustomData(stored, key, value));
  }

  async updateCustomData(id: string, key: string, value: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'updated', (stored) => withChangedCustomData(stored, key, value));
  }

  async deleteCustomData(id: string, key: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'deleted', (stored) => withoutCustomData(stored, key));
  }

  async revalidateVatId(id: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.recomputeAndGet(await this.profiles.revalidateVatId(id));
  }

  async markVatIdValidated(id: string): Promise<AdminSupplierProfileDetail<Date>> {
    return await this.recomputeAndGet(await this.profiles.confirmVatId(id));
  }

  private async recomputeAndGet({ id }: { id: string }): Promise<AdminSupplierProfileDetail<Date>> {
    this.trustScores.triggerRecomputeForProfileId(id);

    return await this.getById(id);
  }

  private async changeCustomData(
    id: string,
    key: string,
    change: 'added' | 'updated' | 'deleted',
    apply: (stored: CustomData) => CustomData,
  ): Promise<AdminSupplierProfileDetail<Date>> {
    assertCustomDataKey(key);

    const profile = await this.repository.getById(id);

    await this.repository.update(id, { customData: apply(normalizeCustomData(profile.customData)) });
    this.events.publishCustomData('supplier', change, { id: profile.id }, key);

    return await this.getById(id);
  }
}
