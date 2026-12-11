/** Cost accounting (cost centers): internal controlling only, never on customer documents. */

export type CostCenterKind = 'primary' | 'auxiliary' | 'overhead';
export type CostCenterDirection = 'income' | 'expense';
export type CostCenterSourceType =
  | 'invoice'
  | 'credit_document'
  | 'supplier_invoice'
  | 'inventory_movement'
  | 'collection_commission'
  | 'vehicle_fuel'
  | 'shipment_carrier_cost'
  | 'journal'
  | 'reallocation'
  | 'allocation';
export type CostCenterOrigin =
  | 'line'
  | 'project'
  | 'addon'
  | 'service_plan'
  | 'inventory_article'
  | 'supplier'
  | 'vehicle'
  | 'tenant_default'
  | 'unassigned'
  | 'document'
  | 'journal'
  | 'manual'
  | 'allocation';
export type CostCenterAssignmentTarget =
  | 'service_plan'
  | 'addon'
  | 'project'
  | 'inventory_article'
  | 'supplier'
  | 'vehicle';

/** Pseudo id for bookings without cost center (filters). */
export const COST_CENTER_UNASSIGNED = 'unassigned';

/** Viewed tenant: `null` = own tenant, a tenant id or `all` (global views only). */
export type CostCenterViewTenant = string | null | undefined;

export interface CostCenter {
  id: string;
  tenantId: string;
  number: string;
  name: string;
  description: string | null;
  kind: CostCenterKind;
  parentId: string | null;
  responsible: string | null;
  isDefault: boolean;
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CostCenterListItem extends CostCenter {
  income: number;
  expense: number;
  result: number;
  totalIncome: number;
  totalExpense: number;
  totalResult: number;
  budgetIncome: number | null;
  budgetExpense: number | null;
  assignmentCount: number;
  bookingCount: number;
}

/** Amount left out of converted figures (no exchange rate), in its own currency. */
export interface CostCenterUnconvertedAmount {
  currency: string;
  amount: number;
}

export interface CostCenterBudget {
  year: number;
  /** In the viewer's functional currency (`CostCenterDetail.currency`). */
  incomeBudget: number;
  expenseBudget: number;
  /** As entered (currency of the editor at the time). */
  enteredCurrency?: string;
  enteredIncomeBudget?: number;
  enteredExpenseBudget?: number;
  note: string | null;
  updatedAt: string;
}

export interface CostCenterDetail extends CostCenter {
  parent: { id: string; number: string; name: string } | null;
  children: Array<{ id: string; number: string; name: string; active: boolean }>;
  budgets: CostCenterBudget[];
  assignments: Array<{ targetType: CostCenterAssignmentTarget; count: number }>;
  /** Currency of the budget figures (the viewer's functional currency). */
  currency: string;
}

export interface CostCenterInput {
  number: string;
  name: string;
  description?: string | null;
  kind?: CostCenterKind;
  parentId?: string | null;
  responsible?: string | null;
  isDefault?: boolean;
  active?: boolean;
  validFrom?: string | null;
  validTo?: string | null;
}

export interface CostCenterBudgetInput {
  incomeBudget: number;
  expenseBudget: number;
  note?: string | null;
}

export interface CostCenterListParams {
  from?: string;
  to?: string;
  search?: string;
  activeOnly?: boolean;
}

export interface CostCenterRange {
  from: string;
  to: string;
}

export interface CostCenterSummary {
  costCenters: number;
  activeCostCenters: number;
  hasDefault: boolean;
  activeAllocationKeys: number;
  income: number;
  expense: number;
  result: number;
  unassignedBookings: number;
  unassignedAmount: number;
  /** Currency of every amount (the viewer's functional currency). */
  currency: string;
  /** Ledger currency of the viewed tenant (reallocations are entered in it); null for all tenants. */
  tenantCurrency: string | null;
  /** Foreign-currency documents waiting for an exchange rate (not in the figures yet). */
  pendingConversion: { documents: number; currencies: string[] };
  unconverted: CostCenterUnconvertedAmount[];
}

export interface CostCenterAmounts {
  income: number;
  expense: number;
}

export interface CostCenterStatistics {
  kpis: {
    income: number;
    expense: number;
    result: number;
    margin: number | null;
    unassigned: number;
    unassignedShare: number;
    costCenters: number;
    budgetIncome: number;
    budgetExpense: number;
    budgetUtilisation: number | null;
  };
  series: Array<{ bucket: string; income: number; expense: number; result: number }>;
  byCostCenter: Array<{
    costCenterId: string | null;
    number: string | null;
    name: string | null;
    income: number;
    expense: number;
    result: number;
  }>;
  bySource: Array<{ sourceType: CostCenterSourceType } & CostCenterAmounts>;
  byOrigin: Array<{ origin: CostCenterOrigin; amount: number; bookings: number }>;
  byTenant: Array<{ tenantId: string } & CostCenterAmounts>;
  budget: Array<{
    costCenterId: string;
    number: string;
    name: string;
    budgetIncome: number;
    budgetExpense: number;
    actualIncome: number;
    actualExpense: number;
  }>;
  /**
   * Calculated internal labour of project hours (employee cost rates) by cost center; never booked. Admins only:
   * null for managers.
   */
  labour?: {
    costNet: number;
    resultAfterLabour: number;
    series: Array<{ bucket: string; labour: number }>;
    byCostCenter: Array<{ costCenterId: string | null; labour: number }>;
  } | null;
  currency: string;
  unconverted: CostCenterUnconvertedAmount[];
}

export interface CostCenterStatisticsParams extends CostCenterRange {
  costCenterId?: string;
}

export interface CostCenterBooking {
  id: string;
  tenantId: string;
  costCenterId: string | null;
  costCenterNumber: string | null;
  costCenterName: string | null;
  bookingDate: string;
  direction: CostCenterDirection;
  /** In the ledger currency of the booking's tenant (`currency`). */
  amount: number;
  currency: string;
  /** Converted foreign-currency documents: amount, currency and rate (units per 1 `currency`) of the document. */
  originalAmount: number | null;
  originalCurrency: string | null;
  fxRate: number | null;
  fxRateDate: string | null;
  sourceType: CostCenterSourceType;
  sourceId: string;
  sourceLineId: string | null;
  sourceEvent: string;
  origin: CostCenterOrigin;
  documentNumber: string | null;
  description: string;
  counterpartyType: string | null;
  counterpartyId: string | null;
  groupId: string | null;
  allocationRunId: string | null;
  reversalOfGroupId: string | null;
  reversed: boolean;
  createdAt: string;
}

export interface CostCenterBookingsParams {
  from?: string;
  to?: string;
  costCenterId?: string;
  direction?: CostCenterDirection;
  sourceType?: CostCenterSourceType;
  origin?: CostCenterOrigin;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CostCenterBookingsPage {
  items: CostCenterBooking[];
  total: number;
  /** Totals of the filter in `currency` (the viewer's functional currency). */
  income: number;
  expense: number;
  currency: string;
  /** Ledger currency of the viewed tenant (reallocations are entered in it); null for all tenants. */
  tenantCurrency: string | null;
  unconverted: CostCenterUnconvertedAmount[];
}

export interface CostCenterAssignmentTargetItem {
  id: string;
  label: string | null;
  /** Identifier shown next to the name (article / supplier number, project owner email). */
  secondary: string | null;
  /** Inactive service plans, addons and articles are still assignable. */
  active: boolean;
  costCenterId: string | null;
  costCenterNumber: string | null;
  costCenterName: string | null;
}

/** Coverage of one master data type: records and how many have a default cost center. */
export interface CostCenterAssignmentCoverage {
  targetType: CostCenterAssignmentTarget;
  total: number;
  assigned: number;
}

/** Assignment targets of one type (filtered) plus how many of them have a default cost center. */
export interface CostCenterAssignmentTargetsPage extends CostCenterPage<CostCenterAssignmentTargetItem> {
  assigned: number;
}

export interface CostCenterAssignmentTargetsParams {
  targetType: CostCenterAssignmentTarget;
  search?: string;
  costCenterId?: string;
  limit?: number;
  offset?: number;
}

export interface CostCenterAssignmentInput {
  targetType: CostCenterAssignmentTarget;
  targetId: string;
  costCenterId: string | null;
}

export interface CostCenterReallocationInput {
  date: string;
  fromCostCenterId: string;
  toCostCenterId: string;
  direction: CostCenterDirection;
  amount: number;
  description: string;
}

export interface CostCenterAllocationShare {
  costCenterId: string;
  percent: number;
  number?: string | null;
  name?: string | null;
}

export interface CostCenterAllocationKey {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  sourceCostCenterId: string;
  sourceNumber: string;
  sourceName: string;
  shares: CostCenterAllocationShare[];
  active: boolean;
  lastPeriod: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CostCenterAllocationKeyInput {
  name: string;
  description?: string | null;
  sourceCostCenterId: string;
  shares: Array<{ costCenterId: string; percent: number }>;
  active?: boolean;
}

export interface CostCenterAllocationPreview {
  keyId: string;
  period: string;
  bookingDate: string;
  baseAmount: number;
  /** Ledger currency of the tenant (base and shares). */
  currency: string;
  sourceCostCenterId: string;
  shares: Array<{ costCenterId: string; number: string; name: string; percent: number; amount: number }>;
  bookedRunId: string | null;
}

export interface CostCenterAllocationRun {
  id: string;
  tenantId: string;
  keyId: string;
  keyName: string;
  period: string;
  baseAmount: number;
  /** Ledger currency of the run's tenant. */
  currency: string | null;
  status: 'booked' | 'reversed';
  trigger: 'manual' | 'automatic';
  createdAt: string;
  reversedAt: string | null;
}

export interface CostCenterPage<T> {
  items: T[];
  total: number;
}

/** Runs page with key figures over every run of the viewed scope. */
export interface CostCenterAllocationRunsPage extends CostCenterPage<CostCenterAllocationRun> {
  summary: {
    booked: number;
    reversed: number;
    /** Booked runs of the monthly automatic run. */
    automatic: number;
    lastPeriod: string | null;
  };
}

export interface CostCenterCatchUpResult {
  invoicesIssued: number;
  invoicesVoided: number;
  creditDocuments: number;
  supplierInvoicesIssued: number;
  supplierInvoicesVoided: number;
  inventoryMovements: number;
  collectionCommissions: number;
  journalEntries: number;
}
