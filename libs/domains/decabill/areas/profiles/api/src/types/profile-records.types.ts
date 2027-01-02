import { type NotificationRoute, type NotificationRouting } from '@decabill/notifications-api';
import type { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';

import type { CustomerReferenceKind } from '../constants/customer-reference.constants';
import type { CustomerType } from '../constants/customer-type.constants';
import type { CustomerDeliveryPreference } from '../constants/profiles.constants';
import type { CustomerTrustLevel } from '../constants/trust-score.constants';

/** A customer as it is stored, without secrets of others. Change it only through the area. */
export interface CustomerRecord {
  id: string;
  userId: string;
  customerNumber: string;
  /** `__shared__` when TENANTS_SHARED_NUMBERS is enabled; otherwise the tenant id. */
  numberScope: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus: VatIdValidationStatus;
  vatIdValidatedAt?: Date | null;
  vatIdValidationSource?: VatIdValidationSource | null;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  /**
   * A recipient with carbon copies per group of emails, used instead of `email`. Without one everything goes to
   * `email`, and without that to the account.
   */
  notificationRouting?: NotificationRouting | null;
  /** `email` (default) or `letter` (documents are also posted, in addition to the email). */
  preferredDeliveryChannel: CustomerDeliveryPreference;
  /** Excluded from dunning (no cases, notices or collection handover for this customer's invoices). */
  dunningBlocked: boolean;
  stripeCustomerId?: string;
  autoBillingEnabled: boolean;
  defaultPaymentMethodExternalId?: string;
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
  /** Preferred e-invoice format (overrides the issuer default; e.g. XRechnung for public-sector buyers). */
  einvoiceFormat?: string | null;
  /** Buyer reference (BT-10): Leitweg-ID for German public buyers, Peppol/purchase order reference otherwise. */
  buyerReference?: string | null;
  /** Electronic address for Peppol / XRechnung as `scheme:id` (EAS code, e.g. `0088:4012345000009`). */
  einvoiceEndpoint?: string | null;
  /**
   * Stored currency of the customer. `null` means the default of the tenant, so ask `CUSTOMER_CURRENCIES` for the one
   * that counts.
   */
  billingCurrency?: string | null;
  /**
   * Standing order reference of the customer (e.g. a framework purchase order): used as "your reference" (BT-13) on
   * documents that carry no order reference of their own.
   */
  standingOrderReference?: string | null;
  /** The customer requires an order reference on every order (offer acceptance and checkout refuse without one). */
  orderReferenceRequired: boolean;
  createdAt: Date;
  updatedAt: Date;
  /**
   * Preferred output language (`en`, `de`) of documents and emails addressed to this person; null follows the
   * default (`BILLING_DEFAULT_LANGUAGE`, else English). Changes only affect future outputs.
   */
  language?: string | null;
}

/** A supplier of the tenant. */
export interface SupplierRecord {
  id: string;
  tenantId: string;
  supplierNumber: string;
  /** `__shared__` when TENANTS_SHARED_NUMBERS is enabled; otherwise the tenant id. */
  numberScope: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus: VatIdValidationStatus;
  vatIdValidatedAt?: Date | null;
  vatIdValidationSource?: VatIdValidationSource | null;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  /** Default expense account number for this supplier's invoices (accounting; chart-independent by number). */
  defaultExpenseAccountNumber?: string | null;
  /** Our customer / account number at the supplier (printed on their documents, used for matching). */
  ourCustomerNumber?: string | null;
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The record of somebody who works for the tenant. It stays when the account loses its role. */
export interface EmployeeRecord {
  id: string;
  tenantId: string;
  userId: string;
  employeeNumber: string;
  /** `__shared__` when TENANTS_SHARED_NUMBERS is enabled; otherwise the tenant id. */
  numberScope: string;
  firstName?: string | null;
  lastName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  /**
   * Internal hourly cost rate (net) in `hourlyCostRateCurrency`: what an hour of this employee costs the company.
   * Admin-only HR data; other currencies carry explicit rates (`billing_catalog_prices`, `employee_hourly_rate`).
   */
  hourlyCostRateNet?: number | string | null;
  hourlyCostRateCurrency?: string | null;
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /**
   * Preferred output language (`en`, `de`) of documents and emails addressed to this person; null follows the
   * default (`BILLING_DEFAULT_LANGUAGE`, else English). Changes only affect future outputs.
   */
  language?: string | null;
}

/** A reference of a customer that can be used again. */
export interface CustomerReferenceRecord {
  id: string;
  tenantId: string;
  /** The customer (user) the reference belongs to. */
  userId: string;
  kind: CustomerReferenceKind;
  value: string;
  /** Date of the customer's document (e.g. the purchase order date). */
  issuedOn?: string | null;
  /** Last day the reference applies (framework orders / contracts); informational. */
  validUntil?: string | null;
  label?: string | null;
  /**
   * Notification route of invoice based emails (invoices, credit notes, payments, dunning notices) of documents that
   * carry this reference; wins over the profile routing.
   */
  notificationRoute?: NotificationRoute | null;
  createdByUserId?: string | null;
  /** Recorded by an admin / manager (not by the customer). */
  createdByAdmin: boolean;
  createdAt: Date;
  updatedAt: Date;
}
