import { isAdministrativeRole, UsersRepository, type UserEntity } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type {
  AdminEmployeeProfileDetailDto,
  AdminEmployeeProfileListItemDto,
  CreateAdminEmployeeProfileDto,
  EmployeeProfileFieldsDto,
  PaginatedAdminEmployeeProfilesResponseDto,
} from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { EmployeeNumberSequencesRepository } from '../repositories/employee-number-sequences.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { mapEmployeeProfileToSearchDocument } from '../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../search/billing-search-index.service';

import { EmployeeProfilesService } from './employee-profiles.service';

/** Keys that name Object.prototype members; rejected so custom data never shadows or reaches the prototype. */
const RESERVED_CUSTOM_DATA_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/** Editable profile fields; anything else in a patch (number, user, tenant) is ignored. */
const EDITABLE_FIELDS = [
  'firstName',
  'lastName',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
  'email',
  'phone',
] as const satisfies readonly (keyof EmployeeProfileFieldsDto)[];

type EditableField = (typeof EDITABLE_FIELDS)[number];

export const EMPLOYEE_PROFILE_ROLE_REQUIRED_MESSAGE =
  'Employee profiles are only available for admin and manager accounts';

/** Administration of employee profiles (admins only; see `AdminEmployeeProfilesController`). */
@Injectable()
export class EmployeeProfilesAdminService {
  constructor(
    private readonly employeeProfilesRepository: EmployeeProfilesRepository,
    private readonly employeeNumberSequencesRepository: EmployeeNumberSequencesRepository,
    private readonly employeeProfilesService: EmployeeProfilesService,
    private readonly usersRepository: UsersRepository,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingSearchIndexService: BillingSearchIndexService,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<PaginatedAdminEmployeeProfilesResponseDto> {
    const { items, total } = await this.employeeProfilesRepository.findAll(limit, offset, search);
    const users = await this.loadUsers(items.map((item) => item.userId));

    return {
      items: items.map((profile) => this.mapListItem(profile, users.get(profile.userId) ?? null)),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<AdminEmployeeProfileDetailDto> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const user = await this.usersRepository.findByIdForTenant(profile.userId);

    return this.mapDetail(profile, user);
  }

  async create(dto: CreateAdminEmployeeProfileDto): Promise<AdminEmployeeProfileDetailDto> {
    const user = await this.usersRepository.findByIdForTenant(dto.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!isAdministrativeRole(user.role)) {
      throw new BadRequestException(EMPLOYEE_PROFILE_ROLE_REQUIRED_MESSAGE);
    }

    if (await this.employeeProfilesRepository.findByUserId(user.id)) {
      throw new ConflictException('Employee profile already exists for user');
    }

    const allocated = await this.employeeNumberSequencesRepository.nextEmployeeNumber();
    let created: EmployeeProfileEntity;

    try {
      created = await this.employeeProfilesRepository.create({
        ...this.normalizePatch(dto),
        userId: user.id,
        employeeNumber: allocated.number,
        numberScope: allocated.numberScope,
        customData: {},
      });
    } catch (error) {
      // Parallel create for the same account: the unique user constraint wins.
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException('Employee profile already exists for user');
      }

      throw error;
    }

    this.billingSearchIndexService.scheduleUpsert('employee-profiles', mapEmployeeProfileToSearchDocument(created));
    this.billingNotificationPublisher.publishEmployeeProfile('employee_profile.created', created);

    return this.mapDetail(created, user);
  }

  async update(id: string, dto: EmployeeProfileFieldsDto): Promise<AdminEmployeeProfileDetailDto> {
    const existing = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const patch = this.normalizePatch(dto);
    const changed = EDITABLE_FIELDS.filter(
      (field) => field in patch && (patch[field] ?? null) !== (existing[field] ?? null),
    );
    const updated = await this.employeeProfilesRepository.update(id, patch);

    this.billingSearchIndexService.scheduleUpsert('employee-profiles', mapEmployeeProfileToSearchDocument(updated));

    if (changed.length > 0) {
      this.billingNotificationPublisher.publishEmployeeProfile('employee_profile.updated', updated, changed);
    }

    return this.mapDetail(updated, await this.usersRepository.findByIdForTenant(updated.userId));
  }

  async delete(id: string): Promise<void> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);

    await this.employeeProfilesRepository.delete(id);
    this.billingSearchIndexService.scheduleDelete('employee-profiles', id);
    this.billingNotificationPublisher.publishEmployeeProfile('employee_profile.deleted', profile);
  }

  async addCustomData(id: string, key: string, value: string): Promise<AdminEmployeeProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new ConflictException('Custom data key already exists');
    }

    return await this.saveCustomData(
      profile,
      Object.fromEntries<string>([...Object.entries(customData), [key, value]]),
      'employee_profile.custom_data_added',
      key,
    );
  }

  async updateCustomData(id: string, key: string, value: string): Promise<AdminEmployeeProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (!Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new NotFoundException('Custom data key not found');
    }

    return await this.saveCustomData(
      profile,
      Object.fromEntries<string>([...Object.entries(customData), [key, value]]),
      'employee_profile.custom_data_updated',
      key,
    );
  }

  async deleteCustomData(id: string, key: string): Promise<AdminEmployeeProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (!Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new NotFoundException('Custom data key not found');
    }

    return await this.saveCustomData(
      profile,
      Object.fromEntries(Object.entries(customData).filter(([entryKey]) => entryKey !== key)),
      'employee_profile.custom_data_deleted',
      key,
    );
  }

  private async saveCustomData(
    profile: EmployeeProfileEntity,
    customData: Record<string, string>,
    event:
      | 'employee_profile.custom_data_added'
      | 'employee_profile.custom_data_updated'
      | 'employee_profile.custom_data_deleted',
    key: string,
  ): Promise<AdminEmployeeProfileDetailDto> {
    const updated = await this.employeeProfilesRepository.update(profile.id, { customData });

    this.billingNotificationPublisher.publish(event, { profileId: updated.id, userId: updated.userId, key });

    return this.mapDetail(updated, await this.usersRepository.findByIdForTenant(updated.userId));
  }

  private async loadUsers(userIds: string[]): Promise<Map<string, UserEntity>> {
    const users = new Map<string, UserEntity>();

    await Promise.all(
      [...new Set(userIds)].map(async (userId) => {
        const user = await this.usersRepository.findByIdForTenant(userId);

        if (user) {
          users.set(userId, user);
        }
      }),
    );

    return users;
  }

  /** Trimmed values, '' clears a field (null), country in upper case; only editable fields pass. */
  private normalizePatch(dto: EmployeeProfileFieldsDto): Partial<Pick<EmployeeProfileEntity, EditableField>> {
    const patch: Partial<Record<EditableField, string | null>> = {};

    for (const field of EDITABLE_FIELDS) {
      if (!(field in dto) || dto[field] === undefined) {
        continue;
      }

      const raw = dto[field];
      const value = typeof raw === 'string' ? raw.trim() : null;

      patch[field] = value ? (field === 'country' ? value.toUpperCase() : value) : null;
    }

    return patch;
  }

  private assertCustomDataKey(key: string): void {
    if (!key || key.length > 64 || !/^[a-zA-Z0-9._-]+$/.test(key) || RESERVED_CUSTOM_DATA_KEYS.has(key)) {
      throw new BadRequestException('Invalid custom data key');
    }
  }

  private normalizeCustomData(value: Record<string, string> | null | undefined): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    const result: Record<string, string> = {};

    for (const [key, entry] of Object.entries(value)) {
      if (RESERVED_CUSTOM_DATA_KEYS.has(key)) {
        continue;
      }

      if (typeof entry === 'string') {
        result[key] = entry;
      } else if (entry != null) {
        result[key] = String(entry);
      }
    }

    return result;
  }

  private mapListItem(profile: EmployeeProfileEntity, user: UserEntity | null): AdminEmployeeProfileListItemDto {
    return {
      ...this.employeeProfilesService.mapResponse(profile),
      userEmail: user?.email ?? null,
      userRole: user?.role ?? null,
      isFormer: !user || !isAdministrativeRole(user.role),
    };
  }

  private mapDetail(profile: EmployeeProfileEntity, user: UserEntity | null): AdminEmployeeProfileDetailDto {
    return {
      ...this.mapListItem(profile, user),
      numberScope: profile.numberScope,
      customData: this.normalizeCustomData(profile.customData),
    };
  }
}
