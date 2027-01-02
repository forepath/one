import { type NotificationRouting } from '@decabill/notifications-api';
import type { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';

import type { CustomerType } from '../constants/customer-type.constants';
import type { CustomerDeliveryPreference } from '../constants/profiles.constants';
import type { CustomerTrustLevel } from '../constants/trust-score.constants';

import type { CustomerCurrencyBlocker } from './customer-currency.types';
import type { AdminOfferProfileCounts, CurrencyPrice } from './profile-sources.types';

/** One page of a list. */
export interface ProfilePage<Item> {
  items: Item[];
  total: number;
  limit: number;
  offset: number;
}

interface PostalAddress {
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

interface StoredTrust<Time> {
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Time | null;
}

interface VatIdState<Time> {
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus;
  vatIdValidatedAt?: Time | null;
  vatIdValidationSource?: VatIdValidationSource | null;
}

/** What the currency of a customer is, and whether it can change. */
export interface CustomerCurrencyInfo {
  /** Stored currency. `null` means the default of the tenant. */
  billingCurrency: string | null;
  /** Currency in which the customer is billed. */
  effectiveCurrency: string;
  /** Nothing is open. */
  currencyChangeable: boolean;
  currencyBlockers: CustomerCurrencyBlocker[];
}

/** The profile of a customer. In answers of the API, `Time` is a text. */
export interface CustomerProfileResponse<Time = string>
  extends PostalAddress,
    VatIdState<Time>,
    Partial<CustomerCurrencyInfo> {
  id: string;
  userId: string;
  customerNumber: string;
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  customerType?: CustomerType | null;
  email?: string | null;
  phone?: string | null;
  /** Empty when everything goes to `email`. */
  notificationRouting?: NotificationRouting;
  /** `null` is the default language of the tenant. */
  language?: string | null;
  preferredDeliveryChannel?: CustomerDeliveryPreference;
  /** Letters can be chosen, because the tenant can send them. */
  postalDeliveryAvailable?: boolean;
  /** `null` is the format of the issuer. */
  einvoiceFormat?: string | null;
  /** BT-10, for example the Leitweg-ID. */
  buyerReference?: string | null;
  /** `scheme:id`, for example `0088:4012345000009`. */
  einvoiceEndpoint?: string | null;
  /** For documents without a reference of their own. */
  standingOrderReference?: string | null;
  orderReferenceRequired?: boolean;
  stripeCustomerId?: string | null;
  autoBillingEnabled?: boolean;
  hasPaymentMethodOnFile?: boolean;
  supportsAutoPayment?: boolean;
  pendingOffersCount?: number;
  actionRequiredOffersCount?: number;
  /** Send it as `X-Entry-Version` with a change, so that nothing of somebody else is overwritten. */
  version: string;
  createdAt: Time;
  updatedAt: Time;
}

export interface AdminCustomerProfileListItem<Time = string> extends StoredTrust<Time> {
  id: string;
  userId: string;
  customerNumber: string;
  userEmail?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  email?: string;
  country?: string;
  billingCurrency?: string | null;
  effectiveCurrency?: string;
  isComplete: boolean;
  stripeCustomerId?: string;
  createdAt: Time;
  updatedAt: Time;
}

export interface AdminCustomerProfileDetail<Time = string> extends CustomerProfileResponse<Time>, StoredTrust<Time> {
  userEmail?: string;
  isComplete: boolean;
  numberScope: string;
  datevDebtorNumber?: number | null;
  offerCounts?: AdminOfferProfileCounts;
  /** Only staff sees it. */
  customData: Record<string, string>;
  /** The same for the custom data alone. */
  customDataVersion: string;
}

export interface AdminSupplierProfileListItem<Time = string> extends StoredTrust<Time> {
  id: string;
  supplierNumber: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  email?: string;
  country?: string;
  isComplete: boolean;
  createdAt: Time;
  updatedAt: Time;
}

export interface AdminSupplierProfileDetail<Time = string>
  extends AdminSupplierProfileListItem<Time>,
    VatIdState<Time> {
  numberScope: string;
  datevCreditorNumber?: number | null;
  customerType?: CustomerType;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  phone?: string;
  /** Account for the expenses of its invoices. */
  defaultExpenseAccountNumber?: string | null;
  /** Our number at the supplier. */
  ourCustomerNumber?: string | null;
  /** Send it as `X-Entry-Version` with a change, so that nothing of somebody else is overwritten. */
  version: string;
  customData: Record<string, string>;
  /** The same for the custom data alone. */
  customDataVersion: string;
}

/** What employees see of their own record. */
export interface EmployeeProfileResponse<Time = string> extends PostalAddress {
  id: string;
  userId: string;
  /** `EMP-000001` */
  employeeNumber: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  language?: string | null;
  isComplete: boolean;
  createdAt: Time;
  updatedAt: Time;
}

export interface AdminEmployeeProfileListItem<Time = string> extends EmployeeProfileResponse<Time>, StoredTrust<Time> {
  /** Login of the account. `null` when it was deleted. */
  userEmail?: string | null;
  userRole?: string | null;
  /** The account is no staff any more, or was deleted. */
  isFormer: boolean;
  /** Internal cost of an hour. */
  hourlyCostRateNet?: number | null;
  hourlyCostRateCurrency?: string | null;
}

export interface AdminEmployeeProfileDetail<Time = string> extends AdminEmployeeProfileListItem<Time> {
  numberScope: string;
  /** Send it as `X-Entry-Version` with a change, so that nothing of somebody else is overwritten. */
  version: string;
  customData: Record<string, string>;
  /** The same for the custom data alone. */
  customDataVersion: string;
  /** Rates in other currencies. */
  hourlyCostRatePrices?: CurrencyPrice[];
}

/** Recorded hours and trips whose cost was calculated again. */
export interface RevaluedEmployeeCosts {
  cleared: number;
  /** The others have no rate yet. */
  valued: number;
}
