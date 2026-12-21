import type { CustomerTrustLevel, CustomerTrustScoreFactor } from './billing.types';

/** Profile kinds with an admin detail page (all of them carry a trust score on the same scale). */
export type ProfileKind = 'customer' | 'supplier' | 'employee';

/** Trust score detail of any profile kind (suppliers have no account: `userId` is null). */
export interface ProfileTrustScoreDetail {
  profileId: string;
  userId: string | null;
  score: number;
  level: CustomerTrustLevel;
  baseScore: number;
  factors: CustomerTrustScoreFactor[];
  computedAt: string;
  sources: string[];
}

export interface ProfileTrustSnapshot {
  score: number | null;
  level: CustomerTrustLevel | null;
  updatedAt: string | null;
}

export interface CurrencyAmount {
  currency: string;
  amount: number;
}

/** Security state of the account behind a customer or employee profile (no secrets). */
export interface AccountSecuritySummary {
  userId: string;
  email: string;
  role: 'admin' | 'manager' | 'user' | string;
  createdAt: string;
  emailConfirmedAt: string | null;
  lockedAt: string | null;
  externalProvider: string | null;
  totpEnabled: boolean;
  emailTwoFactorEnabled: boolean;
  webauthnCredentialCount: number;
  twoFactorEnabled: boolean;
  activeSessionCount: number;
  lastActivityAt: string | null;
  failedSignInCount: number;
  failedSignInThreshold: number;
  signInBlockedUntil: string | null;
}

export interface CustomerProfileOverview {
  profileId: string;
  userId: string;
  trust: ProfileTrustSnapshot;
  account: AccountSecuritySummary | null;
  counts: {
    activeSubscriptions: number;
    totalSubscriptions: number;
    openInvoices: number;
    overdueInvoices: number;
    totalInvoices: number;
    openBalance: CurrencyAmount[];
    lastInvoiceAt: string | null;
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
  };
}

export interface SupplierProfileOverview {
  profileId: string;
  trust: ProfileTrustSnapshot;
  counts: {
    bookedInvoices: number;
    openInvoices: number;
    draftInvoices: number;
    openBalance: CurrencyAmount[];
    spendLast12Months: CurrencyAmount[];
    lastInvoiceAt: string | null;
    contracts: number;
    articles: number;
    documents: number;
  };
}

export interface EmployeeMonthlyHours {
  month: string;
  minutes: number;
  cost: CurrencyAmount[];
}

export interface EmployeeProfileOverview {
  profileId: string;
  userId: string;
  trust: ProfileTrustSnapshot;
  account: AccountSecuritySummary | null;
  counts: {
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
  };
}

export interface EmployeeTimeEntryItem {
  id: string;
  projectId: string;
  projectName: string;
  ticketId: string | null;
  ticketTitle: string | null;
  description: string | null;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  costRateNet: number | null;
  costCurrency: string | null;
  invoiceId: string | null;
  billedAt: string | null;
}

export interface PaginatedEmployeeTimeEntries {
  items: EmployeeTimeEntryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface EmployeeTimeEntriesParams {
  limit?: number;
  offset?: number;
  from?: string;
  to?: string;
}
