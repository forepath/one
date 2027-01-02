import type {
  AdminEmployeeProfileDetail,
  AdminEmployeeProfileListItem,
  ProfilePage,
  RevaluedEmployeeCosts,
} from '@decabill/profiles-api';
import { USERS, type UserRecord, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { isAdministrativeRole } from '@forepath/shared/backend/util-access';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import type {
  CreateAdminEmployeeProfileDto,
  EmployeeProfileFieldsDto,
  RevalueEmployeeCostsDto,
} from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { EmployeeNumberSequencesRepository } from '../repositories/employee-number-sequences.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import {
  assertCustomDataKey,
  type CustomData,
  normalizeCustomData,
  withChangedCustomData,
  withCustomData,
  withoutCustomData,
} from '../utils/custom-data.utils';
import { toEmployeeDetail, toEmployeeListItem } from '../utils/employee-profile-answers.utils';
import { listChangedFields, toEmployeeProfilePatch } from '../utils/employee-profile-patch.utils';
import { mapEmployeeProfileToSearchDocument } from '../utils/employees-search-document.utils';

import { EmployeeRatesService } from './employee-rates.service';
import { ProfileContributionsService } from './profile-contributions.service';
import { ProfileEventsService } from './profile-events.service';
import { EmployeeTrustScoreService } from './trust-scores/employee-trust-score.service';

const alreadyExists = (): ConflictException => new ConflictException('Employee profile already exists for user');

/** Employees, for administrators. */
@Injectable()
export class EmployeeProfilesAdminService {
  constructor(
    private readonly repository: EmployeeProfilesRepository,
    private readonly numbers: EmployeeNumberSequencesRepository,
    private readonly rates: EmployeeRatesService,
    private readonly trustScores: EmployeeTrustScoreService,
    private readonly contributions: ProfileContributionsService,
    private readonly events: ProfileEventsService,
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<ProfilePage<AdminEmployeeProfileListItem<Date>>> {
    const { items, total } = await this.repository.listPage(limit, offset, search);
    const profiles = await Promise.all(items.map((profile) => this.trustScores.ensureFreshSnapshot(profile)));
    const users = new Map<string, UserRecord | null>(
      await Promise.all(
        [...new Set(items.map(({ userId }) => userId))].map(
          async (userId) => [userId, await this.users.findByIdForTenant(userId)] as const,
        ),
      ),
    );

    return {
      items: profiles.map((profile) => toEmployeeListItem(profile, users.get(profile.userId))),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.toDetail(await this.trustScores.ensureFreshSnapshot(await this.repository.getById(id)));
  }

  async create(dto: CreateAdminEmployeeProfileDto): Promise<AdminEmployeeProfileDetail<Date>> {
    const user = await this.users.findByIdForTenant(dto.userId);

    if (!user) throw new NotFoundException('User not found');

    if (!isAdministrativeRole(user.role)) {
      throw new BadRequestException('Employee profiles are only available for admin and manager accounts');
    }

    if (await this.repository.findByUserId(user.id)) throw alreadyExists();

    const rate = this.rates.toChange(dto, null);
    const { number, numberScope } = await this.numbers.nextEmployeeNumber();
    const created = await this.repository
      .create({
        ...toEmployeeProfilePatch(dto),
        ...rate.columns,
        userId: user.id,
        employeeNumber: number,
        numberScope,
        customData: {},
      })
      .catch((error: unknown) => {
        // Somebody else created it at the same time.
        throw isUniqueConstraintViolation(error) ? alreadyExists() : error;
      });

    await this.rates.save(created.id, rate);
    this.index(created);
    this.events.publishEmployee('created', created);

    if (rate.touched) await this.rates.valuePending(created.tenantId);

    return await this.toDetail(created);
  }

  async update(id: string, dto: EmployeeProfileFieldsDto): Promise<AdminEmployeeProfileDetail<Date>> {
    const existing = await this.repository.getById(id);
    const patch = toEmployeeProfilePatch(dto);
    const rate = this.rates.toChange(dto, existing);
    const hasNewRate = await this.rates.isDifferent(rate, existing);
    // Only the name of the field: what an hour costs never goes to webhooks.
    const changed = [...listChangedFields(patch, existing), ...(hasNewRate ? ['hourlyCostRate'] : [])];
    const updated = await this.repository.update(id, { ...patch, ...rate.columns });

    await this.rates.save(id, rate);
    this.index(updated);

    if (changed.length > 0) this.events.publishEmployee('updated', updated, changed);

    if (hasNewRate) await this.rates.valuePending(updated.tenantId);

    return await this.toDetail(updated);
  }

  /** Values the hours of a period again at the current rate, after a correction. */
  async revalue(id: string, { from, to }: RevalueEmployeeCostsDto): Promise<RevaluedEmployeeCosts> {
    const profile = await this.repository.getById(id);

    if (from && to && from > to) throw new BadRequestException('From must not be after to');

    return await this.rates.revalue(profile, { from, to });
  }

  async delete(id: string): Promise<void> {
    const profile = await this.repository.getById(id);

    await this.contributions.assertDeletable({ kind: 'employee', profileId: id, userId: profile.userId });
    await this.repository.delete(id);
    await this.rates.deleteAll(id);
    this.searchIndex.scheduleDelete('employee-profiles', id);
    this.events.publishEmployee('deleted', profile);
  }

  async addCustomData(id: string, key: string, value: string): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'added', (stored) => withCustomData(stored, key, value));
  }

  async updateCustomData(id: string, key: string, value: string): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'updated', (stored) => withChangedCustomData(stored, key, value));
  }

  async deleteCustomData(id: string, key: string): Promise<AdminEmployeeProfileDetail<Date>> {
    return await this.changeCustomData(id, key, 'deleted', (stored) => withoutCustomData(stored, key));
  }

  private index(profile: EmployeeProfileEntity): void {
    this.searchIndex.scheduleUpsert('employee-profiles', mapEmployeeProfileToSearchDocument(profile));
  }

  private async toDetail(profile: EmployeeProfileEntity): Promise<AdminEmployeeProfileDetail<Date>> {
    return toEmployeeDetail(
      profile,
      await this.users.findByIdForTenant(profile.userId),
      await this.rates.list(profile.id),
    );
  }

  private async changeCustomData(
    id: string,
    key: string,
    change: 'added' | 'updated' | 'deleted',
    apply: (stored: CustomData) => CustomData,
  ): Promise<AdminEmployeeProfileDetail<Date>> {
    assertCustomDataKey(key);

    const profile = await this.repository.getById(id);
    const customData = apply(normalizeCustomData(profile.customData, { skipReserved: true }));
    const updated = await this.repository.update(id, { customData });

    this.events.publishCustomData('employee', change, updated, key);

    return await this.toDetail(updated);
  }
}
