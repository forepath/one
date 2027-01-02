import type { CustomerCurrencyBlocker } from './customer-currency.types';
import type { CustomerReferenceValue } from './customer-reference.types';
import type {
  CustomerOverviewCounts,
  EmployeeOverviewCounts,
  EmployeeTimeEntry,
  EmployeeTimeEntryFilter,
  SupplierOverviewCounts,
} from './profile-overview.types';
import type { TrustScoreFactor, TrustScoreSubject } from './trust-score.types';

/**
 * What another area knows about a customer, a supplier or an employee. Everything is optional and only covers the
 * current tenant. On the server `Manager` is the `EntityManager`, to read in a transaction.
 */
export interface ProfileContribution<Manager = unknown> {
  /** Counts for the detail page. Each count comes from one area. */
  countForCustomer?(customer: { userId: string; profileId: string }): Promise<Partial<CustomerOverviewCounts<Date>>>;
  countForSupplier?(supplierId: string): Promise<Partial<SupplierOverviewCounts<Date>>>;
  countForEmployee?(employee: { userId: string; profileId: string }): Promise<Partial<EmployeeOverviewCounts>>;
  /** Factors of the trust score. Only those that apply. */
  listTrustFactors?(subject: TrustScoreSubject): Promise<TrustScoreFactor[]>;
  /** Open business in the current currency of a customer. */
  listCurrencyBlockers?(userId: string, manager?: Manager): Promise<CustomerCurrencyBlocker[]>;
  /** Why a profile cannot be deleted, as a sentence for the answer of the API. */
  findDeletionBlocker?(subject: TrustScoreSubject): Promise<string | null>;
  /** Which of these references a final document of the customer uses. Upper and lower case do not matter. */
  listUsedReferences?(userId: string, references: readonly CustomerReferenceValue[]): Promise<CustomerReferenceValue[]>;
  /** Time that an employee recorded, the newest first. Only one area has it. */
  listTimeEntries?(
    userId: string,
    filter: EmployeeTimeEntryFilter<Date> & { limit: number; offset: number },
  ): Promise<{ items: EmployeeTimeEntry<Date>[]; total: number }>;
}

export interface ProfileContributionsApi<Manager = unknown> {
  /** In the order in which they are asked. */
  listContributions(): readonly ProfileContribution<Manager>[];
}
