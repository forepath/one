/**
 * Cost accounting (Kostenstellenrechnung): internal controlling dimension. Cost centers never appear on customer
 * documents (invoices, PDFs, e-invoices, customer APIs); they live in their own ledger and are stamped on accounting
 * journal lines / DATEV KOST1 for the internal books only.
 */

/** Cost center class: primary (direct income / production), auxiliary (internal services) or overhead. */
export enum CostCenterKind {
  PRIMARY = 'primary',
  AUXILIARY = 'auxiliary',
  OVERHEAD = 'overhead',
}

export const COST_CENTER_KINDS = Object.values(CostCenterKind);

export enum CostCenterDirection {
  INCOME = 'income',
  EXPENSE = 'expense',
}

export const COST_CENTER_DIRECTIONS = Object.values(CostCenterDirection);

/** Where a cost center booking comes from. */
export enum CostCenterSourceType {
  INVOICE = 'invoice',
  CREDIT_DOCUMENT = 'credit_document',
  SUPPLIER_INVOICE = 'supplier_invoice',
  INVENTORY_MOVEMENT = 'inventory_movement',
  COLLECTION_COMMISSION = 'collection_commission',
  /** Vehicle fuel / charging entries not covered by a supplier invoice. */
  VEHICLE_FUEL = 'vehicle_fuel',
  /** Actual carrier cost of a shipment (source id `<shipment id>:<revision>`; a new revision reverses the previous). */
  SHIPMENT_CARRIER_COST = 'shipment_carrier_cost',
  /** P&L lines of accounting entries without a document of their own (manual, bank, processor fees, depreciation …). */
  JOURNAL = 'journal',
  REALLOCATION = 'reallocation',
  ALLOCATION = 'allocation',
}

export const COST_CENTER_SOURCE_TYPES = Object.values(CostCenterSourceType);

/** Bookings derived from documents: re-resolved by a rebuild; manual reallocations and allocation runs are kept. */
export const COST_CENTER_AUTOMATIC_SOURCE_TYPES: readonly CostCenterSourceType[] = [
  CostCenterSourceType.INVOICE,
  CostCenterSourceType.CREDIT_DOCUMENT,
  CostCenterSourceType.SUPPLIER_INVOICE,
  CostCenterSourceType.INVENTORY_MOVEMENT,
  CostCenterSourceType.COLLECTION_COMMISSION,
  CostCenterSourceType.VEHICLE_FUEL,
  CostCenterSourceType.SHIPMENT_CARRIER_COST,
  CostCenterSourceType.JOURNAL,
];

/** How the cost center of a booking was determined (defaults chain). */
export enum CostCenterOrigin {
  LINE = 'line',
  PROJECT = 'project',
  ADDON = 'addon',
  SERVICE_PLAN = 'service_plan',
  INVENTORY_ARTICLE = 'inventory_article',
  SUPPLIER = 'supplier',
  /** Default cost center of the vehicle (supplier invoice lines and fuel entries of a vehicle). */
  VEHICLE = 'vehicle',
  TENANT_DEFAULT = 'tenant_default',
  UNASSIGNED = 'unassigned',
  /** Split along the cost centers of the underlying invoice (credit notes, collection commission). */
  DOCUMENT = 'document',
  /** Cost center number on the accounting journal line. */
  JOURNAL = 'journal',
  MANUAL = 'manual',
  ALLOCATION = 'allocation',
}

export const COST_CENTER_ORIGINS = Object.values(CostCenterOrigin);

/** Master data a default cost center can be assigned to. */
export enum CostCenterAssignmentTarget {
  SERVICE_PLAN = 'service_plan',
  ADDON = 'addon',
  PROJECT = 'project',
  INVENTORY_ARTICLE = 'inventory_article',
  SUPPLIER = 'supplier',
  VEHICLE = 'vehicle',
}

export const COST_CENTER_ASSIGNMENT_TARGETS = Object.values(CostCenterAssignmentTarget);

export enum CostCenterAllocationRunStatus {
  BOOKED = 'booked',
  REVERSED = 'reversed',
}

export enum CostCenterAllocationTrigger {
  MANUAL = 'manual',
  AUTOMATIC = 'automatic',
}

/** Accounting entry source types whose P&L lines are taken over (documents are booked from the documents). */
export const COST_CENTER_JOURNAL_SOURCE_TYPES = [
  'manual',
  'bank_transaction',
  'processor_transaction',
  'fixed_asset',
  'settlement',
] as const;

/** Cost center numbers: letters, digits, dot, dash, underscore (DATEV KOST1 allows 36 characters). */
export const COST_CENTER_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

/** Allocation period `YYYY-MM`. */
export const COST_CENTER_PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Tenant setting: book active allocation keys for the previous month automatically. */
export const COST_CENTER_ALLOCATION_AUTO_RUN_SETTING = 'BILLING_COST_CENTER_ALLOCATION_AUTO_RUN';

/** Pseudo cost center id for bookings without a cost center (filters). */
export const COST_CENTER_UNASSIGNED = 'unassigned';
