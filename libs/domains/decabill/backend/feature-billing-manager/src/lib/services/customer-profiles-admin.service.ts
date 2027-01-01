import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { normalizeNotificationRouting } from '../constants/notification-routing.constants';
import type {
  AdminCustomerProfileDetailDto,
  AdminCustomerProfileListItemDto,
  CreateAdminCustomerProfileDto,
  PaginatedAdminCustomerProfilesResponseDto,
} from '../dto/admin-customer-profile.dto';
import type { CustomerProfileResponseDto } from '../dto/customer-profile-response.dto';
import type { CustomerProfileDto } from '../dto/customer-profile.dto';
import type { CustomerTrustScoreResponseDto } from '../dto/customer-trust-score.dto';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { OfferProfileSummaryService } from '../offers/services/offer-profile-summary.service';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { DatevDebtorAccountsRepository } from '../repositories/datev-debtor-accounts.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { mapCustomerProfileToSearchDocument } from '../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import { CustomerTrustScoreService } from '../trust-score/customer-trust-score.service';
import { buildCustomerCurrencyInfo } from '../utils/customer-currency-info.util';

import { CustomerCurrencyService } from './customer-currency.service';
import { CustomerProfilesService } from './customer-profiles.service';

/** Keys that name Object.prototype members; rejected so custom data never shadows or reaches the prototype. */
const RESERVED_CUSTOM_DATA_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

@Injectable()
export class CustomerProfilesAdminService {
  constructor(
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly usersRepository: UsersRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly customerTrustScoreService: CustomerTrustScoreService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly datevDebtorAccountsRepository: DatevDebtorAccountsRepository,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    private readonly offerProfileSummaryService: OfferProfileSummaryService,
    private readonly customerCurrencyService: CustomerCurrencyService,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<PaginatedAdminCustomerProfilesResponseDto> {
    const { items, total } = await this.customerProfilesRepository.findAll(limit, offset, search);
    const profiles = await Promise.all(
      items.map((profile) => this.customerTrustScoreService.ensureFreshSnapshot(profile)),
    );
    const userIds = [...new Set(items.map((item) => item.userId))];
    const userEmailById = new Map<string, string>();

    await Promise.all(
      userIds.map(async (userId) => {
        const user = await this.usersRepository.findByIdForTenant(userId);

        if (user?.email) {
          userEmailById.set(userId, user.email);
        }
      }),
    );

    return {
      items: profiles.map((profile) => this.mapListItem(profile, userEmailById.get(profile.userId))),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<AdminCustomerProfileDetailDto> {
    const profile = await this.customerTrustScoreService.ensureFreshSnapshot(
      await this.customerProfilesRepository.findByIdOrThrow(id),
    );
    const user = await this.usersRepository.findByIdForTenant(profile.userId);
    const debtor = await this.datevDebtorAccountsRepository.findByTenantAndUserId(
      getRequiredTenantId(),
      profile.userId,
    );

    return await this.mapDetail(profile, user?.email, debtor?.debtorNumber ?? null);
  }

  /**
   * Changes the customer's billing currency (`null` = tenant default); same rule as for customers: only while nothing
   * is open (409 `CustomerCurrencyChangeBlockedException` with `blockers`).
   */
  async changeCurrency(id: string, currency: string | null): Promise<AdminCustomerProfileDetailDto> {
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);

    await this.customerCurrencyService.change(profile.userId, currency);

    return await this.getById(id);
  }

  async getTrustScore(id: string): Promise<CustomerTrustScoreResponseDto> {
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const summary = await this.customerTrustScoreService.getSummaryForProfileId(id);

    return {
      profileId: profile.id,
      userId: profile.userId,
      score: summary.score,
      level: summary.level,
      baseScore: summary.baseScore,
      factors: summary.factors,
      computedAt: summary.computedAt,
      sources: summary.sources,
    };
  }

  async recomputeTrustScore(id: string): Promise<CustomerTrustScoreResponseDto> {
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const summary = await this.customerTrustScoreService.recomputeForProfileId(id);

    return {
      profileId: profile.id,
      userId: profile.userId,
      score: summary.score,
      level: summary.level,
      baseScore: summary.baseScore,
      factors: summary.factors,
      computedAt: summary.computedAt,
      sources: summary.sources,
    };
  }

  async create(dto: CreateAdminCustomerProfileDto): Promise<CustomerProfileResponseDto> {
    const user = await this.usersRepository.findByIdForTenant(dto.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.customerProfilesRepository.findByUserId(dto.userId);

    if (existing) {
      throw new BadRequestException('Customer profile already exists for user');
    }

    const { userId, ...profileFields } = dto;
    const profile = await this.customerProfilesService.upsert(userId, profileFields);

    this.billingSearchIndexService.scheduleUpsert(
      'customer-profiles',
      mapCustomerProfileToSearchDocument(profile, getRequiredTenantId()),
    );

    return this.mapResponse(profile);
  }

  async update(id: string, dto: CustomerProfileDto): Promise<CustomerProfileResponseDto> {
    const existing = await this.customerProfilesRepository.findByIdOrThrow(id);
    const updated = await this.customerProfilesService.upsert(existing.userId, this.sanitizeUpdate(dto));

    this.billingSearchIndexService.scheduleUpsert(
      'customer-profiles',
      mapCustomerProfileToSearchDocument(updated, getRequiredTenantId()),
    );

    return this.mapResponse(updated);
  }

  async delete(id: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const invoiceCount = await this.invoicesRepository.countByUserId(profile.userId);

    if (invoiceCount > 0) {
      throw new BadRequestException('Cannot delete profile for user with invoices');
    }

    const subscriptions = await this.subscriptionsRepository.findAllByUser(profile.userId, 1, 0);

    if (subscriptions.length > 0) {
      throw new BadRequestException('Cannot delete profile for user with subscriptions');
    }

    await this.customerProfilesRepository.delete(id);
    this.billingSearchIndexService.scheduleDelete('customer-profiles', id);
    this.billingNotificationPublisher.publishCustomerProfile('customer_profile.deleted', profile);
  }

  async addCustomData(id: string, key: string, value: string): Promise<AdminCustomerProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new ConflictException('Custom data key already exists');
    }

    const next = Object.fromEntries<string>([...Object.entries(customData), [key, value]]);
    const updated = await this.customerProfilesRepository.update(id, { customData: next });
    const user = await this.usersRepository.findByIdForTenant(updated.userId);
    const debtor = await this.datevDebtorAccountsRepository.findByTenantAndUserId(
      getRequiredTenantId(),
      updated.userId,
    );

    this.billingNotificationPublisher.publish(
      'customer_profile.custom_data_added',
      { profileId: updated.id, userId: updated.userId, key },
      updated.userId,
    );

    return this.mapDetail(updated, user?.email, debtor?.debtorNumber ?? null);
  }

  async updateCustomData(id: string, key: string, value: string): Promise<AdminCustomerProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (!Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new NotFoundException('Custom data key not found');
    }

    const next = Object.fromEntries<string>([...Object.entries(customData), [key, value]]);
    const updated = await this.customerProfilesRepository.update(id, { customData: next });
    const user = await this.usersRepository.findByIdForTenant(updated.userId);
    const debtor = await this.datevDebtorAccountsRepository.findByTenantAndUserId(
      getRequiredTenantId(),
      updated.userId,
    );

    this.billingNotificationPublisher.publish(
      'customer_profile.custom_data_updated',
      { profileId: updated.id, userId: updated.userId, key },
      updated.userId,
    );

    return this.mapDetail(updated, user?.email, debtor?.debtorNumber ?? null);
  }

  async deleteCustomData(id: string, key: string): Promise<AdminCustomerProfileDetailDto> {
    this.assertCustomDataKey(key);
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const customData = this.normalizeCustomData(profile.customData);

    if (!Object.prototype.hasOwnProperty.call(customData, key)) {
      throw new NotFoundException('Custom data key not found');
    }

    const next = Object.fromEntries(Object.entries(customData).filter(([entryKey]) => entryKey !== key));
    const updated = await this.customerProfilesRepository.update(id, { customData: next });
    const user = await this.usersRepository.findByIdForTenant(updated.userId);
    const debtor = await this.datevDebtorAccountsRepository.findByTenantAndUserId(
      getRequiredTenantId(),
      updated.userId,
    );

    this.billingNotificationPublisher.publish(
      'customer_profile.custom_data_deleted',
      { profileId: updated.id, userId: updated.userId, key },
      updated.userId,
    );

    return this.mapDetail(updated, user?.email, debtor?.debtorNumber ?? null);
  }

  private assertCustomDataKey(key: string): void {
    if (!key || key.length > 64 || !/^[a-zA-Z0-9._-]+$/.test(key) || RESERVED_CUSTOM_DATA_KEYS.has(key)) {
      throw new BadRequestException('Invalid custom data key');
    }
  }

  private sanitizeUpdate(dto: CustomerProfileDto): CustomerProfileDto {
    const { ...fields } = dto;

    return fields;
  }

  private normalizeCustomData(value: Record<string, string> | null | undefined): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    const result: Record<string, string> = {};

    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === 'string') {
        result[key] = entry;
      } else if (entry != null) {
        result[key] = String(entry);
      }
    }

    return result;
  }

  /** Stored billing currency or the tenant default (`BILLING_DEFAULT_CURRENCY`, default EUR). */
  private effectiveCurrency(profile: CustomerProfileEntity): string {
    return profile.billingCurrency
      ? profile.billingCurrency.toUpperCase()
      : this.customerCurrencyService.tenantDefaultCurrency();
  }

  private mapListItem(profile: CustomerProfileEntity, userEmail?: string): AdminCustomerProfileListItemDto {
    return {
      id: profile.id,
      userId: profile.userId,
      customerNumber: profile.customerNumber,
      userEmail,
      firstName: profile.firstName,
      lastName: profile.lastName,
      company: profile.company,
      email: profile.email,
      country: profile.country,
      billingCurrency: profile.billingCurrency ?? null,
      effectiveCurrency: this.effectiveCurrency(profile),
      isComplete: this.customerProfilesService.isProfileComplete(profile),
      stripeCustomerId: profile.stripeCustomerId,
      trustScore: profile.trustScore,
      trustLevel: profile.trustLevel,
      trustScoreUpdatedAt: profile.trustScoreUpdatedAt,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  private mapResponse(row: CustomerProfileEntity): CustomerProfileResponseDto {
    return {
      id: row.id,
      userId: row.userId,
      customerNumber: row.customerNumber,
      firstName: row.firstName,
      lastName: row.lastName,
      company: row.company,
      customerType: row.customerType,
      vatId: row.vatId,
      vatIdValidationStatus: row.vatIdValidationStatus,
      vatIdValidatedAt: row.vatIdValidatedAt,
      vatIdValidationSource: row.vatIdValidationSource,
      addressLine1: row.addressLine1,
      addressLine2: row.addressLine2,
      postalCode: row.postalCode,
      city: row.city,
      state: row.state,
      country: row.country,
      email: row.email,
      phone: row.phone,
      notificationRouting: normalizeNotificationRouting(row.notificationRouting),
      language: row.language ?? null,
      preferredDeliveryChannel: row.preferredDeliveryChannel ?? DocumentDeliveryChannel.EMAIL,
      postalDeliveryAvailable: this.customerProfilesService.isPostalDeliveryAvailable(),
      einvoiceFormat: row.einvoiceFormat ?? null,
      buyerReference: row.buyerReference ?? null,
      einvoiceEndpoint: row.einvoiceEndpoint ?? null,
      standingOrderReference: row.standingOrderReference ?? null,
      orderReferenceRequired: row.orderReferenceRequired ?? false,
      stripeCustomerId: row.stripeCustomerId,
      autoBillingEnabled: row.autoBillingEnabled ?? false,
      hasPaymentMethodOnFile: Boolean(row.defaultPaymentMethodExternalId),
      billingCurrency: row.billingCurrency ?? null,
      effectiveCurrency: this.effectiveCurrency(row),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async mapDetail(
    profile: CustomerProfileEntity,
    userEmail?: string,
    datevDebtorNumber: number | null = null,
  ): Promise<AdminCustomerProfileDetailDto> {
    const offerCounts = await this.offerProfileSummaryService.getAdminCountsByStatus(profile.userId);
    const currency = await buildCustomerCurrencyInfo(this.customerCurrencyService, profile);

    return {
      ...this.mapResponse(profile),
      ...currency,
      numberScope: profile.numberScope,
      datevDebtorNumber,
      userEmail,
      isComplete: this.customerProfilesService.isProfileComplete(profile),
      trustScore: profile.trustScore,
      trustLevel: profile.trustLevel,
      trustScoreUpdatedAt: profile.trustScoreUpdatedAt,
      offerCounts,
      customData: this.normalizeCustomData(profile.customData),
    };
  }

  async markVatIdValidated(id: string): Promise<CustomerProfileResponseDto> {
    const updated = await this.customerProfilesService.markVatIdValidatedByAdmin(id);

    return this.mapResponse(updated);
  }

  async revalidateVatId(id: string): Promise<CustomerProfileResponseDto> {
    const profile = await this.customerProfilesRepository.findByIdOrThrow(id);
    const updated = await this.customerProfilesService.revalidateVatId(profile.userId);

    return this.mapResponse(updated);
  }
}
