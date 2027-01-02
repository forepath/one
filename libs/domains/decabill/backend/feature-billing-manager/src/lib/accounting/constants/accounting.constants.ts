import { AccountingAccountRole, AccountingAccountType } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET_ACCOUNT_TYPES: AccountingAccountType[] = [
  AccountingAccountType.ASSET,
  AccountingAccountType.LIABILITY,
  AccountingAccountType.EQUITY,
];

export const PROFIT_AND_LOSS_ACCOUNT_TYPES: AccountingAccountType[] = [
  AccountingAccountType.REVENUE,
  AccountingAccountType.EXPENSE,
];

/**
 * Roles a chart template may leave out: postings fall back to another account when the chart has none (vehicle costs →
 * the default expense account). Templates provide them only where a national standard account exists (DE SKR03/04).
 */
export const OPTIONAL_ACCOUNT_ROLES: ReadonlySet<AccountingAccountRole> = new Set([
  AccountingAccountRole.VEHICLE_COSTS,
]);

export enum AccountingMethod {
  /** Double entry with balance sheet and P&L (HGB Bilanz, PCG, IFRS …). */
  ACCRUAL = 'accrual',
  /** Cash-basis profit (EÜR §4 Abs. 3 EStG and equivalents); journal kept double entry, reports by payment date. */
  CASH = 'cash',
}

export enum VatBasis {
  /** VAT due when invoiced (Soll-Versteuerung). */
  INVOICE = 'invoice',
  /** VAT due when paid (Ist-Versteuerung). */
  PAYMENT = 'payment',
}

export enum FiscalYearStatus {
  OPEN = 'open',
  CLOSED = 'closed',
}

export enum AccountingPeriodStatus {
  OPEN = 'open',
  /** Festschreibung: no new postings, entries immutable (corrections go into an open period). */
  LOCKED = 'locked',
}

export enum JournalEntryKind {
  /** Generated from a business document or event. */
  AUTOMATIC = 'automatic',
  MANUAL = 'manual',
  OPENING = 'opening',
  CLOSING = 'closing',
  REVERSAL = 'reversal',
  DEPRECIATION = 'depreciation',
  VAT_SETTLEMENT = 'vat_settlement',
}

/** Business sources of automatic postings (with event, the idempotency key). */
export enum JournalSourceType {
  INVOICE = 'invoice',
  CREDIT_DOCUMENT = 'credit_document',
  VOID_DOCUMENT = 'void_document',
  SETTLEMENT = 'settlement',
  SUPPLIER_INVOICE = 'supplier_invoice',
  BANK_TRANSACTION = 'bank_transaction',
  PROCESSOR_TRANSACTION = 'processor_transaction',
  INVENTORY_MOVEMENT = 'inventory_movement',
  FIXED_ASSET = 'fixed_asset',
  VAT_RETURN = 'vat_return',
  FISCAL_YEAR = 'fiscal_year',
  MANUAL = 'manual',
  OPENING_BALANCE = 'opening_balance',
  /** Collection case events (agency commission on payouts). */
  COLLECTION_EVENT = 'collection_event',
  /** Fleet fuel / charging entries paid in cash, by bank or privately (not covered by a supplier invoice). */
  VEHICLE_FUEL = 'vehicle_fuel',
}

export enum JournalLinkType {
  INVOICE = 'invoice',
  CREDIT_DOCUMENT = 'credit_document',
  VOID_DOCUMENT = 'void_document',
  SUPPLIER_INVOICE = 'supplier_invoice',
  SETTLEMENT = 'settlement',
  PAYMENT_ATTEMPT = 'payment_attempt',
  PAYMENT_REFUND = 'payment_refund',
  BANK_TRANSACTION = 'bank_transaction',
  PROCESSOR_TRANSACTION = 'processor_transaction',
  INVENTORY_MOVEMENT = 'inventory_movement',
  FIXED_ASSET = 'fixed_asset',
  OFFER = 'offer',
  PROJECT = 'project',
  SUBSCRIPTION = 'subscription',
  STORED_FILE = 'stored_file',
  VAT_RETURN = 'vat_return',
  JOURNAL_ENTRY = 'journal_entry',
  VEHICLE = 'vehicle',
  VEHICLE_FUEL_ENTRY = 'vehicle_fuel_entry',
  VEHICLE_ACCIDENT = 'vehicle_accident',
}

export const JOURNAL_LINK_TYPES = Object.values(JournalLinkType);

export enum JournalLinkRole {
  SOURCE = 'source',
  RECEIPT = 'receipt',
  SETTLES = 'settles',
  RELATED = 'related',
}

export enum CounterpartyType {
  CUSTOMER = 'customer',
  SUPPLIER = 'supplier',
}

export const ACCOUNTING_MONEY_SCALE = 2;
