/** Tenant dunning mode (`DUNNING_MODE`). */
export enum DunningMode {
  /** No dunning: overdue invoices are only flagged (as before). */
  OFF = 'off',
  /** The daily job proposes due notices; admins release them (action center, Administration → Dunning). */
  PROPOSAL = 'proposal',
  /** The daily job issues and sends due notices itself. */
  AUTOMATIC = 'automatic',
}

export const DUNNING_MODES = Object.values(DunningMode);

/** Tenant collection handover mode (`COLLECTION_MODE`). */
export enum CollectionMode {
  /** Invoices past the last notice's deadline are listed as ready; admins hand them over. */
  MANUAL = 'manual',
  /** The daily job hands them over to the tenant's collection provider. */
  AUTOMATIC = 'automatic',
}

export const COLLECTION_MODES = Object.values(CollectionMode);

/** Statutory / agreed default interest rule (`DUNNING_INTEREST_RULE`). */
export enum DunningInterestRule {
  OFF = 'off',
  /** § 288 BGB: base rate (§ 247 BGB) + 5 pp (consumers) / + 9 pp (businesses). */
  DE_BGB_288 = 'de_bgb_288',
  /** Late Payment Directive 2011/7/EU minimum: ECB reference rate + 8 pp, business debtors only. */
  EU_LATE_PAYMENT = 'eu_late_payment',
  /** Contractually agreed fixed rate (`DUNNING_INTEREST_FIXED_RATE_PERCENT`), all debtors. */
  FIXED = 'fixed',
}

export const DUNNING_INTEREST_RULES = Object.values(DunningInterestRule);

/** Lifecycle of an invoice's dunning case (mirrored on `billing_invoices.dunning_status`). */
export enum DunningStatus {
  /** Overdue and tracked; notices are issued when their level becomes due. */
  ACTIVE = 'active',
  /** Paused by an admin (dispute, payment plan) until `paused_until` or until resumed. */
  PAUSED = 'paused',
  /** Handed over to a collection provider: no further notices. */
  IN_COLLECTION = 'in_collection',
  /** Principal settled, written off, voided or withdrawn; nothing further happens. */
  CLOSED = 'closed',
}

export const DUNNING_STATUSES = Object.values(DunningStatus);
export const OPEN_DUNNING_STATUSES: DunningStatus[] = [DunningStatus.ACTIVE, DunningStatus.PAUSED];

/** Why a case was closed. */
export enum DunningCloseReason {
  PAID = 'paid',
  SETTLED = 'settled',
  WRITTEN_OFF = 'written_off',
  VOIDED = 'voided',
  COLLECTION_CLOSED = 'collection_closed',
}

/** Kinds of dunning charges (booked on receipt as income, VAT-free damages). */
export enum DunningChargeKind {
  /** Default interest (§ 288 BGB / directive / agreed rate). */
  INTEREST = 'interest',
  /** 40 € flat fee for business debtors (§ 288(5) BGB, directive Art. 6); once per invoice. */
  FLAT_FEE = 'flat_fee',
  /** Documented material / postage costs of a later notice (never on level 1). */
  COST_REIMBURSEMENT = 'cost_reimbursement',
}

/** Statutory flat fee for business debtors (EUR). */
export const DUNNING_FLAT_FEE_AMOUNT = 40;
/** Upper bound of the per-notice cost reimbursement (only actually incurred material / postage costs). */
export const DUNNING_COST_REIMBURSEMENT_MAX = 5;
/** Maximum number of dunning levels per tenant. */
export const DUNNING_MAX_LEVELS = 9;
export const DUNNING_TEXT_MAX_LENGTH = 2000;
export const DUNNING_LEVEL_NAME_MAX_LENGTH = 100;
export const DUNNING_DAYS_MAX = 365;
/** Pause reasons / admin notes. */
export const DUNNING_NOTE_MAX_LENGTH = 500;

/**
 * Level at which an order block / service suspension applies: `off`, a dunning level (1..9: the customer has an
 * invoice at that level or higher) or `collection` (an invoice of the customer is in collection).
 */
export const DUNNING_THRESHOLD_PATTERN = '^(off|[1-9]|collection)$';
export type DunningThreshold = 'off' | 'collection' | number;

export function parseDunningThreshold(raw: string | null | undefined): DunningThreshold {
  const value = (raw ?? '').trim().toLowerCase();

  if (value === 'collection') {
    return 'collection';
  }

  const level = Number(value);

  return Number.isInteger(level) && level >= 1 && level <= DUNNING_MAX_LEVELS ? level : 'off';
}

/** Level definition (tenant table row or built-in default). */
export interface DunningLevelDefinition {
  level: number;
  name: string;
  /** Level 1: days after the invoice due date; later levels: days after the previous notice's deadline. */
  daysAfterPrevious: number;
  /** Payment deadline printed on the notice (days after issue). */
  paymentDeadlineDays: number;
  /** Documented cost reimbursement of this notice (level 1: always 0). */
  costReimbursement: number;
  introText: string | null;
  closingText: string | null;
}

/** Built-in levels used while a tenant has not defined its own. */
export const DEFAULT_DUNNING_LEVELS: readonly DunningLevelDefinition[] = [
  {
    level: 1,
    name: 'Payment reminder',
    daysAfterPrevious: 7,
    paymentDeadlineDays: 10,
    costReimbursement: 0,
    introText:
      'We could not find a payment for the invoice listed below yet. This may simply have been overlooked. Please transfer the amount due by the deadline stated.',
    closingText: 'If you have already paid in the meantime, please disregard this reminder.',
  },
  {
    level: 2,
    name: 'Dunning notice',
    daysAfterPrevious: 3,
    paymentDeadlineDays: 10,
    costReimbursement: 0,
    introText:
      'Despite our payment reminder, the invoice listed below is still unpaid. Please transfer the amount due, including the charges listed, by the deadline stated.',
    closingText: 'If you have already paid in the meantime, please disregard this notice.',
  },
  {
    level: 3,
    name: 'Final notice',
    daysAfterPrevious: 3,
    paymentDeadlineDays: 7,
    costReimbursement: 0,
    introText:
      'The invoice listed below remains unpaid despite our reminders. This is our final notice before we take further steps.',
    closingText:
      'If we do not receive the amount due by the deadline, we will hand the claim over to a collection agency without further notice. This causes additional costs for you.',
  },
];
