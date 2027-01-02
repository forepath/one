import { normalizeNotificationRouting } from '@decabill/notifications-api';
import {
  ACCOUNT_NUMBERS,
  type AccountNumbersApi,
  type AdminCustomerProfileDetail,
  type AdminCustomerProfileListItem,
  CUSTOMER_CHANNELS,
  type CustomerChannelsApi,
  CustomerDeliveryPreference,
  type CustomerProfileResponse,
  OFFER_COUNTS,
  type OfferCountsApi,
} from '@decabill/profiles-api';
import { USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { CUSTOMER_DATA_VERSION, CUSTOMER_PROFILE_VERSION } from '../constants/profile-versions.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { normalizeCustomData } from '../utils/custom-data.utils';
import { buildCustomerCurrencyInfo } from '../utils/customer-currency-info.utils';
import { isProfileComplete } from '../utils/profile-fields.utils';

import { CustomerCurrencyService } from './customer-currency.service';

/** Builds the answers about customers, with what other areas know about them. */
@Injectable()
export class CustomerProfileAnswersService {
  constructor(
    private readonly currencies: CustomerCurrencyService,
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(CUSTOMER_CHANNELS) private readonly channels: CustomerChannelsApi,
    @Inject(OFFER_COUNTS) private readonly offers: OfferCountsApi,
    @Inject(ACCOUNT_NUMBERS) private readonly accountNumbers: AccountNumbersApi,
  ) {}

  /** For the customer. */
  async toOwnProfile(profile: CustomerProfileEntity): Promise<CustomerProfileResponse<Date>> {
    const supportsAutoPayment = this.channels.supportsAutoPayment();
    const { pendingOffersCount, actionRequiredOffersCount } = await this.offers.getCustomerCounts(profile.userId);

    return {
      ...this.toProfile(profile),
      supportsAutoPayment,
      ...(await buildCustomerCurrencyInfo(this.currencies, profile)),
      pendingOffersCount,
      actionRequiredOffersCount,
    };
  }

  /** For staff, after something was saved. */
  toProfile(profile: CustomerProfileEntity): CustomerProfileResponse<Date> {
    return {
      id: profile.id,
      userId: profile.userId,
      customerNumber: profile.customerNumber,
      firstName: profile.firstName,
      lastName: profile.lastName,
      company: profile.company,
      customerType: profile.customerType,
      vatId: profile.vatId,
      vatIdValidationStatus: profile.vatIdValidationStatus,
      vatIdValidatedAt: profile.vatIdValidatedAt,
      vatIdValidationSource: profile.vatIdValidationSource,
      addressLine1: profile.addressLine1,
      addressLine2: profile.addressLine2,
      postalCode: profile.postalCode,
      city: profile.city,
      state: profile.state,
      country: profile.country,
      email: profile.email,
      phone: profile.phone,
      notificationRouting: normalizeNotificationRouting(profile.notificationRouting),
      language: profile.language ?? null,
      preferredDeliveryChannel: profile.preferredDeliveryChannel ?? CustomerDeliveryPreference.EMAIL,
      postalDeliveryAvailable: this.channels.isPostalDeliveryAvailable(),
      einvoiceFormat: profile.einvoiceFormat ?? null,
      buyerReference: profile.buyerReference ?? null,
      einvoiceEndpoint: profile.einvoiceEndpoint ?? null,
      standingOrderReference: profile.standingOrderReference ?? null,
      orderReferenceRequired: profile.orderReferenceRequired ?? false,
      stripeCustomerId: profile.stripeCustomerId,
      autoBillingEnabled: profile.autoBillingEnabled ?? false,
      hasPaymentMethodOnFile: Boolean(profile.defaultPaymentMethodExternalId),
      billingCurrency: profile.billingCurrency ?? null,
      effectiveCurrency: this.effectiveCurrency(profile),
      version: CUSTOMER_PROFILE_VERSION.of(profile),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  toListItem(profile: CustomerProfileEntity, userEmail?: string): AdminCustomerProfileListItem<Date> {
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
      isComplete: isProfileComplete(profile),
      stripeCustomerId: profile.stripeCustomerId,
      trustScore: profile.trustScore,
      trustLevel: profile.trustLevel,
      trustScoreUpdatedAt: profile.trustScoreUpdatedAt,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  async toDetail(profile: CustomerProfileEntity): Promise<AdminCustomerProfileDetail<Date>> {
    const user = await this.users.findByIdForTenant(profile.userId);
    const datevDebtorNumber = await this.accountNumbers.findDebtorNumber(profile.userId);
    const offerCounts = await this.offers.getAdminCountsByStatus(profile.userId);

    return {
      ...this.toProfile(profile),
      ...(await buildCustomerCurrencyInfo(this.currencies, profile)),
      numberScope: profile.numberScope,
      datevDebtorNumber,
      userEmail: user?.email,
      isComplete: isProfileComplete(profile),
      trustScore: profile.trustScore,
      trustLevel: profile.trustLevel,
      trustScoreUpdatedAt: profile.trustScoreUpdatedAt,
      offerCounts,
      customData: normalizeCustomData(profile.customData),
      customDataVersion: CUSTOMER_DATA_VERSION.of(profile),
    };
  }

  private effectiveCurrency({ billingCurrency }: CustomerProfileEntity): string {
    return billingCurrency ? billingCurrency.toUpperCase() : this.currencies.tenantDefaultCurrency();
  }
}
