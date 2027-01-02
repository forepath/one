import { type NotificationRoute } from '@decabill/notifications-api';

import type { CustomerCurrencyBlocker } from './types/customer-currency.types';
import type {
  CustomerReferenceActor,
  CustomerReferenceSnapshot,
  CustomerReferenceValue,
} from './types/customer-reference.types';
import type {
  CustomerRecord,
  CustomerReferenceRecord,
  EmployeeRecord,
  SupplierRecord,
} from './types/profile-records.types';

/** The customers of the current tenant. On the server `Manager` is the `EntityManager`, to read in a transaction. */
export interface CustomersApi<Manager = unknown> {
  findByUserId(userId: string, manager?: Manager): Promise<CustomerRecord | null>;
  listByUserIds(userIds: readonly string[], manager?: Manager): Promise<CustomerRecord[]>;
  /** By the id of the profile. Answers the request with 404 when it is missing. */
  getById(id: string, manager?: Manager): Promise<CustomerRecord>;
  countAll(): Promise<number>;
  /** Belongs into every answer with a profile, so that nobody overwrites changes of others. */
  versionOf(profile: CustomerRecord): string;
  /** Everything that an order needs is there: name, email and postal address. */
  isProfileComplete(profile: CustomerRecord | null): boolean;
  /** Stores what the payment provider told about the customer. */
  updatePayment(id: string, payment: CustomerPaymentPatch): Promise<CustomerRecord>;
}

export type CustomerPaymentPatch = Partial<
  Pick<CustomerRecord, 'stripeCustomerId' | 'autoBillingEnabled' | 'defaultPaymentMethodExternalId'>
>;

/** In which currency customers are billed: their own, otherwise the default of the tenant. */
export interface CustomerCurrenciesApi<Manager = unknown> {
  tenantDefaultCurrency(): string;
  resolve(userId: string, manager?: Manager): Promise<string>;
  /** One query for all. Every given customer is in the answer. */
  resolveMany(userIds: string[], manager?: Manager): Promise<Map<string, string>>;
  /** What has to be closed before the currency can change. */
  openItems(userId: string, manager?: Manager): Promise<CustomerCurrencyBlocker[]>;
}

/** The suppliers of the current tenant. */
export interface SuppliersApi<Manager = unknown> {
  /** In any tenant, for postings that already know whose supplier it is. */
  findInAnyTenant(id: string, manager?: Manager): Promise<SupplierRecord | null>;
  getById(id: string, manager?: Manager): Promise<SupplierRecord>;
  countAll(): Promise<number>;
}

/** Records of the people who work for the current tenant. */
export interface EmployeesApi<Manager = unknown> {
  findByUserId(userId: string, manager?: Manager): Promise<EmployeeRecord | null>;
}

/** References that customers use again, and the rules for orders. */
export interface CustomerReferencesApi {
  /** Refuses the order (400) when the customer wants a reference on every order and there is none. */
  assertOrderReferenceForCustomer(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
  ): Promise<void>;
  /** Remembers the references of a document. Known ones stay as they are. */
  registerSnapshot(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
    actor: CustomerReferenceActor,
  ): Promise<void>;
  /** Files of the references, for electronic invoices. Empty when something fails. */
  supportingDocumentsFor(
    document: CustomerReferenceSnapshot & { userId: string },
  ): Promise<{ id: string; description: string }[]>;
  /** An order or a final document uses it. */
  isInUse(reference: CustomerReferenceValue & { userId: string }): Promise<boolean>;
}

/** Looks up references without any effect. Emails need it, so it must not send any itself. */
export interface ReferenceLookupApi<Manager = unknown> {
  findReference(id: string, manager?: Manager): Promise<CustomerReferenceRecord | null>;
  /** Route of the first reference that has one: order, contract, project, buyer. */
  findRoute(userId: string, document: CustomerReferenceSnapshot, manager?: Manager): Promise<NotificationRoute | null>;
}

export interface TrustScoresApi {
  /** Calculates the score of a customer again in the background. Errors are only logged. */
  triggerRecomputeForUser(userId: string): void;
}

/** The language in which customers get emails. */
export interface CustomerEmailLanguagesApi {
  /** Without a choice of the customer it is the default of the tenant. */
  getLanguage(userId: string): Promise<'de' | 'en'>;
}
