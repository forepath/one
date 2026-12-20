import { isAdministrativeRole, UsersRepository, type UserEntity } from '@forepath/identity/backend';
import { normalizeOutputLanguage } from '@forepath/shared/backend/util-i18n';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import type {
  AdminEmployeeProfileDetailDto,
  AdminEmployeeProfileListItemDto,
  CreateAdminEmployeeProfileDto,
  EmployeeProfileFieldsDto,
  PaginatedAdminEmployeeProfilesResponseDto,
  RevalueEmployeeCostsDto,
  RevalueEmployeeCostsResponseDto,
} from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import {
  ProjectCostValuationService,
  tenantFunctionalCurrency,
} from '../projects/services/project-cost-valuation.service';
import { EmployeeNumberSequencesRepository } from '../repositories/employee-number-sequences.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { mapEmployeeProfileToSearchDocument } from '../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import { EmployeeTrustScoreService } from '../trust-score/employee-trust-score.service';

import { CatalogPricesService } from './catalog-prices.service';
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
  'language',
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
    @Optional() private readonly catalogPrices?: CatalogPricesService,
    @Optional() private readonly costValuation?: ProjectCostValuationService,
    @Optional() private readonly employeeTrustScoreService?: EmployeeTrustScoreService,
  ) {}

  private async freshTrust(profile: EmployeeProfileEntity): Promise<EmployeeProfileEntity> {
    return this.employeeTrustScoreService ? await this.employeeTrustScoreService.ensureFreshSnapshot(profile) : profile;
  }

  async list(limit: number, offset: number, search?: string): Promise<PaginatedAdminEmployeeProfilesResponseDto> {
    const { items: loaded, total } = await this.employeeProfilesRepository.findAll(limit, offset, search);
    const items = await Promise.all(loaded.map((profile) => this.freshTrust(profile)));
    const users = await this.loadUsers(items.map((item) => item.userId));

    return {
      items: items.map((profile) => this.mapListItem(profile, users.get(profile.userId) ?? null)),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<AdminEmployeeProfileDetailDto> {
    const profile = await this.freshTrust(await this.employeeProfilesRepository.findByIdOrThrow(id));
    const user = await this.usersRepository.findByIdForTenant(profile.userId);

    return await this.mapDetailWithPrices(profile, user);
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

    const rate = this.normalizeRate(dto, null);
    const allocated = await this.employeeNumberSequencesRepository.nextEmployeeNumber();
    let created: EmployeeProfileEntity;

    try {
      created = await this.employeeProfilesRepository.create({
        ...this.normalizePatch(dto),
        ...rate.columns,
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

    await this.saveRatePrices(created.id, rate);
    this.billingSearchIndexService.scheduleUpsert('employee-profiles', mapEmployeeProfileToSearchDocument(created));
    this.billingNotificationPublisher.publishEmployeeProfile('employee_profile.created', created);
    await this.valueHours(created.tenantId, rate.touched);

    return await this.mapDetailWithPrices(created, user);
  }

  async update(id: string, dto: EmployeeProfileFieldsDto): Promise<AdminEmployeeProfileDetailDto> {
    const existing = await this.employeeProfilesRepository.findByIdOrThrow(id);
    const patch = this.normalizePatch(dto);
    const rate = this.normalizeRate(dto, existing);
    const changed: string[] = EDITABLE_FIELDS.filter(
      (field) => field in patch && (patch[field] ?? null) !== (existing[field] ?? null),
    );
    const rateChanged =
      rate.touched &&
      ((rate.columns.hourlyCostRateNet ?? null) !==
        (existing.hourlyCostRateNet != null ? Number(existing.hourlyCostRateNet) : null) ||
        (rate.columns.hourlyCostRateCurrency ?? null) !== (existing.hourlyCostRateCurrency ?? null) ||
        (rate.prices !== undefined && !(await this.samePrices(id, rate.prices))));

    if (rateChanged) {
      // Field name only: the rate itself never leaves the console (webhooks stay thin).
      changed.push('hourlyCostRate');
    }

    const updated = await this.employeeProfilesRepository.update(id, { ...patch, ...rate.columns });

    await this.saveRatePrices(id, rate);
    this.billingSearchIndexService.scheduleUpsert('employee-profiles', mapEmployeeProfileToSearchDocument(updated));

    if (changed.length > 0) {
      this.billingNotificationPublisher.publishEmployeeProfile('employee_profile.updated', updated, changed);
    }

    // A new rate values the employee's hours without a rate yet; valued hours keep theirs (see `revalue`).
    await this.valueHours(updated.tenantId, rateChanged);

    return await this.mapDetailWithPrices(updated, await this.usersRepository.findByIdForTenant(updated.userId));
  }

  /** Values the employee's hours of a period again at the current rate (after a rate correction). */
  async revalue(id: string, dto: RevalueEmployeeCostsDto): Promise<RevalueEmployeeCostsResponseDto> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);

    if (dto.from && dto.to && dto.from > dto.to) {
      throw new BadRequestException('From must not be after to');
    }

    if (!this.costValuation) {
      return { cleared: 0, valued: 0 };
    }

    const { cleared, result } = await this.costValuation.revalue(profile.tenantId, profile.userId, dto);

    return { cleared, valued: (result?.timeEntries ?? 0) + (result?.trips ?? 0) };
  }

  async delete(id: string): Promise<void> {
    const profile = await this.employeeProfilesRepository.findByIdOrThrow(id);

    await this.employeeProfilesRepository.delete(id);
    await this.catalogPrices?.deleteForTarget(CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE, id);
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

    return await this.mapDetailWithPrices(updated, await this.usersRepository.findByIdForTenant(updated.userId));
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

      patch[field] =
        field === 'language'
          ? normalizeOutputLanguage(value)
          : value
            ? field === 'country'
              ? value.toUpperCase()
              : value
            : null;
    }

    return patch;
  }

  /**
   * Rate columns of a create / update: a rate needs a currency (default: the tenant's functional currency); removing
   * the rate removes its other-currency rates. `prices` undefined = keep the stored ones.
   */
  private normalizeRate(
    dto: EmployeeProfileFieldsDto,
    existing: EmployeeProfileEntity | null,
  ): {
    touched: boolean;
    columns: Partial<Pick<EmployeeProfileEntity, 'hourlyCostRateNet' | 'hourlyCostRateCurrency'>>;
    prices?: Array<{ currency: string; amount: number }>;
    currency: string;
  } {
    const touched =
      dto.hourlyCostRateNet !== undefined ||
      dto.hourlyCostRateCurrency !== undefined ||
      dto.hourlyCostRatePrices !== undefined;
    const net =
      dto.hourlyCostRateNet !== undefined
        ? dto.hourlyCostRateNet
        : existing?.hourlyCostRateNet != null
          ? Number(existing.hourlyCostRateNet)
          : null;
    const currency = normalizeCurrency(
      dto.hourlyCostRateCurrency ?? existing?.hourlyCostRateCurrency ?? tenantFunctionalCurrency(),
    );

    if (!touched) {
      return { touched, columns: {}, currency };
    }

    if (net === null) {
      return {
        touched,
        columns: { hourlyCostRateNet: null, hourlyCostRateCurrency: null },
        prices: [],
        currency,
      };
    }

    const prices = dto.hourlyCostRatePrices;
    const seen = new Set<string>();

    for (const price of prices ?? []) {
      const validated =
        this.catalogPrices?.validatePrice(
          CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
          price.currency,
          price.amount,
          currency,
        ) ?? price;

      if (seen.has(validated.currency)) {
        throw new BadRequestException(`Currency ${validated.currency} is listed more than once`);
      }

      seen.add(validated.currency);
    }

    return {
      touched,
      columns: { hourlyCostRateNet: net, hourlyCostRateCurrency: currency },
      // A new rate currency must not keep an explicit rate of its own.
      prices,
      currency,
    };
  }

  private async saveRatePrices(
    profileId: string,
    rate: { touched: boolean; prices?: Array<{ currency: string; amount: number }>; currency: string },
  ): Promise<void> {
    if (!this.catalogPrices || !rate.touched) {
      return;
    }

    if (rate.prices !== undefined) {
      await this.catalogPrices.replaceAll(
        CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
        profileId,
        rate.prices,
        undefined,
        rate.currency,
      );
    } else {
      await this.catalogPrices
        .delete(CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE, profileId, rate.currency)
        .catch(() => undefined);
    }
  }

  private async samePrices(profileId: string, next: Array<{ currency: string; amount: number }>): Promise<boolean> {
    const current = this.catalogPrices
      ? await this.catalogPrices.listForTargets(CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE, [profileId])
      : new Map();
    const key = (list: Array<{ currency: string; amount: number }>) =>
      list
        .map((p) => `${normalizeCurrency(p.currency, '')}:${Number(p.amount)}`)
        .sort()
        .join('|');

    return key(current.get(profileId) ?? []) === key(next);
  }

  private async valueHours(tenantId: string, changed: boolean): Promise<void> {
    if (!changed) {
      return;
    }

    await this.costValuation?.valuePending({ tenantId }).catch(() => undefined);
  }

  private async mapDetailWithPrices(
    profile: EmployeeProfileEntity,
    user: UserEntity | null,
  ): Promise<AdminEmployeeProfileDetailDto> {
    const prices = this.catalogPrices
      ? await this.catalogPrices.listForTargets(CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE, [profile.id])
      : new Map();

    return { ...this.mapDetail(profile, user), hourlyCostRatePrices: prices.get(profile.id) ?? [] };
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
      hourlyCostRateNet: profile.hourlyCostRateNet != null ? Number(profile.hourlyCostRateNet) : null,
      hourlyCostRateCurrency: profile.hourlyCostRateCurrency ?? null,
      trustScore: profile.trustScore ?? null,
      trustLevel: profile.trustLevel ?? null,
      trustScoreUpdatedAt: profile.trustScoreUpdatedAt ?? null,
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
