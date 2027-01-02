import type { AccountSecuritySummary } from './account-security.types';
import type { ProfileTrustSnapshot } from './trust-score.types';

/** Amounts are never added up across currencies. */
export interface CurrencyAmount {
  currency: string;
  amount: number;
}

export interface CustomerOverviewCounts<Time = string> {
  activeSubscriptions: number;
  totalSubscriptions: number;
  openInvoices: number;
  overdueInvoices: number;
  totalInvoices: number;
  openBalance: CurrencyAmount[];
  lastInvoiceAt: Time | null;
  openDunningCases: number;
  highestDunningLevel: number;
  openCollectionCases: number;
  pendingOffers: number;
  projects: number;
  openOrders: number;
  totalOrders: number;
  openShipments: number;
  references: number;
  documents: number;
  openLendings: number;
}

export interface SupplierOverviewCounts<Time = string> {
  bookedInvoices: number;
  openInvoices: number;
  draftInvoices: number;
  openBalance: CurrencyAmount[];
  spendLast12Months: CurrencyAmount[];
  lastInvoiceAt: Time | null;
  contracts: number;
  articles: number;
  documents: number;
}

export interface EmployeeMonthlyHours {
  /** First day of the month. */
  month: string;
  minutes: number;
  cost: CurrencyAmount[];
}

export interface EmployeeOverviewCounts {
  minutesLast3Months: number;
  minutesLast12Months: number;
  costLast12Months: CurrencyAmount[];
  activeProjects: number;
  ticketsCreated: number;
  tripsLast12Months: number;
  kmLast12Months: number;
  fuelEntriesLast12Months: number;
  accidentsLast12Months: number;
  openLendings: number;
  documents: number;
  latestLicenceCheck: { result: string; checkedOn: string; nextCheckDue: string } | null;
  monthlyHours: EmployeeMonthlyHours[];
}

interface ProfileOverview<Time> {
  profileId: string;
  trust: ProfileTrustSnapshot<Time>;
}

interface AccountProfileOverview<Time> extends ProfileOverview<Time> {
  userId: string;
  /** `null` without an account in the tenant. Missing for access tokens that may not see accounts. */
  account?: AccountSecuritySummary<Time> | null;
}

export interface CustomerProfileOverview<Time = string> extends AccountProfileOverview<Time> {
  counts: CustomerOverviewCounts<Time>;
}

export interface SupplierProfileOverview<Time = string> extends ProfileOverview<Time> {
  counts: SupplierOverviewCounts<Time>;
}

export interface EmployeeProfileOverview<Time = string> extends AccountProfileOverview<Time> {
  counts: EmployeeOverviewCounts;
}

/** Time that an employee recorded for a project. */
export interface EmployeeTimeEntry<Time = string> {
  id: string;
  projectId: string;
  projectName: string;
  ticketId: string | null;
  ticketTitle: string | null;
  description: string | null;
  startedAt: Time;
  endedAt: Time;
  durationMinutes: number;
  costRateNet: number | null;
  costCurrency: string | null;
  invoiceId: string | null;
  billedAt: Time | null;
}

export interface EmployeeTimeEntryPage<Time = string> {
  items: EmployeeTimeEntry<Time>[];
  total: number;
  limit: number;
  offset: number;
}

export interface EmployeeTimeEntryFilter<Time = string> {
  limit?: number;
  offset?: number;
  from?: Time;
  to?: Time;
}
