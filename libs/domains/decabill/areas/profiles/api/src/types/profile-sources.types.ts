import type { AccountSecuritySummary } from './account-security.types';

/** Offers of a customer. */
export interface OfferCountsApi {
  /** What the customer sees. */
  getCustomerCounts(userId: string): Promise<CustomerOfferCounts>;
  getAdminCountsByStatus(userId: string): Promise<AdminOfferProfileCounts>;
}

export interface CustomerOfferCounts {
  pendingOffersCount: number;
  actionRequiredOffersCount: number;
}

export interface AdminOfferProfileCounts {
  draft: number;
  archived: number;
  accepted: number;
  declined: number;
  expired: number;
  revoked: number;
}

/** Ways to reach and charge customers that depend on what the operator has set up. */
export interface CustomerChannelsApi {
  /** Letters can be sent. */
  isPostalDeliveryAvailable(): boolean;
  /** The payment provider can charge customers on its own. */
  supportsAutoPayment(): boolean;
}

/** Numbers of customers and suppliers in the accounting software. */
export interface AccountNumbersApi {
  findDebtorNumber(userId: string): Promise<number | null>;
  findCreditorNumber(supplierId: string): Promise<number | null>;
}

export interface CurrencyPrice {
  currency: string;
  amount: number;
}

/** What an hour of an employee costs. The base rate is in the record, rates in other currencies are not. */
export interface EmployeeRatesApi {
  /** Currency of rates without one of their own. */
  functionalCurrency(): string;
  /** Refuses a wrong rate (400) and returns it with its currency in upper case. */
  validateRate(price: CurrencyPrice, baseCurrency: string): CurrencyPrice;
  listRates(profileId: string): Promise<CurrencyPrice[]>;
  replaceRates(profileId: string, rates: readonly CurrencyPrice[], baseCurrency: string): Promise<void>;
  deleteRate(profileId: string, currency: string): Promise<void>;
  deleteAllRates(profileId: string): Promise<void>;
  /** Values recorded hours that have no rate yet. */
  valuePendingHours(tenantId: string): Promise<void>;
  /** Values the hours of a period again at the current rate. */
  revalueHours(
    tenantId: string,
    userId: string,
    period: { from?: string | null; to?: string | null },
  ): Promise<{ cleared: number; valued: number }>;
}

/** Files that belong to references, for example the signed order. */
export interface ReferenceFilesApi<Manager = unknown> {
  listFiles(referenceIds: readonly string[]): Promise<ReferenceFile[]>;
  deleteFiles(referenceId: string, manager: Manager): Promise<void>;
}

export interface ReferenceFile {
  id: string;
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  uploadedByAdmin: boolean;
  createdAt: Date;
}

export interface AccountSecurityApi {
  findByUserId(userId: string): Promise<AccountSecuritySummary<Date> | null>;
}

/** Settings of other areas for customers who have not chosen something themselves. */
export interface ProfileDefaultsApi {
  findCurrency(): string | undefined;
  findLanguage(): string | undefined;
}
