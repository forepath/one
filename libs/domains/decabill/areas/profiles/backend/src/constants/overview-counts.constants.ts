import type { CustomerOverviewCounts, EmployeeOverviewCounts, SupplierOverviewCounts } from '@decabill/profiles-api';

/** The answer names every count, also when no area has such records. */
export const NO_CUSTOMER_COUNTS: CustomerOverviewCounts<Date> = {
  activeSubscriptions: 0,
  totalSubscriptions: 0,
  openInvoices: 0,
  overdueInvoices: 0,
  totalInvoices: 0,
  openBalance: [],
  lastInvoiceAt: null,
  openDunningCases: 0,
  highestDunningLevel: 0,
  openCollectionCases: 0,
  pendingOffers: 0,
  projects: 0,
  openOrders: 0,
  totalOrders: 0,
  openShipments: 0,
  references: 0,
  documents: 0,
  openLendings: 0,
};

export const NO_SUPPLIER_COUNTS: SupplierOverviewCounts<Date> = {
  bookedInvoices: 0,
  openInvoices: 0,
  draftInvoices: 0,
  openBalance: [],
  spendLast12Months: [],
  lastInvoiceAt: null,
  contracts: 0,
  articles: 0,
  documents: 0,
};

export const NO_EMPLOYEE_COUNTS: EmployeeOverviewCounts = {
  minutesLast3Months: 0,
  minutesLast12Months: 0,
  costLast12Months: [],
  activeProjects: 0,
  ticketsCreated: 0,
  tripsLast12Months: 0,
  kmLast12Months: 0,
  fuelEntriesLast12Months: 0,
  accidentsLast12Months: 0,
  openLendings: 0,
  documents: 0,
  latestLicenceCheck: null,
  monthlyHours: [],
};
