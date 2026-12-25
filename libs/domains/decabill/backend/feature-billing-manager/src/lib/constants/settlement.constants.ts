/** Kind of document a settlement belongs to. */
export enum SettlementDocumentType {
  INVOICE = 'invoice',
  SUPPLIER_INVOICE = 'supplier_invoice',
}

/**
 * Settlement kinds. `amount` is always positive; the effect on the open balance follows from the kind:
 * reducing kinds lower the balance due, increasing kinds raise it again.
 */
export enum SettlementType {
  /** Cash received (customer) / paid (supplier). */
  PAYMENT = 'payment',
  /** Payment taken back (chargeback, return debit, manual "mark unpaid"). */
  PAYMENT_REVERSAL = 'payment_reversal',
  /** Partial credit note / supplier credit applied to the document. */
  CREDIT = 'credit',
  /** Money paid back to the customer (or refunded by the supplier) from an overpayment or credit. */
  REFUND = 'refund',
  /** Uncollectible receivable written off (Forderungsverlust). */
  WRITE_OFF = 'write_off',
  /** Takes back a write-off when money or a credit note for the written-off claim arrives after all. */
  WRITE_OFF_REVERSAL = 'write_off_reversal',
  /** Cash discount (Skonto) granted / received. */
  DISCOUNT = 'discount',
  /** Customer credit (negative balance of another document) applied to this document. */
  CREDIT_TRANSFER_IN = 'credit_transfer_in',
  /** Customer credit of this document moved to another document. */
  CREDIT_TRANSFER_OUT = 'credit_transfer_out',
  /**
   * Part of a payment on a dunned invoice that exceeded the principal and settled default interest (booked as interest
   * income, VAT-free). Raises the balance by the amount the payment over-reduced it.
   */
  DEFAULT_INTEREST = 'default_interest',
  /** Like `default_interest` for the flat fee / documented dunning costs (booked as other income, VAT-free). */
  DUNNING_CHARGE = 'dunning_charge',
  /** Takes back collected default interest when the payment that paid it is reversed or refunded. */
  INTEREST_REVERSAL = 'interest_reversal',
  /** Takes back collected dunning charges when the payment that paid them is reversed or refunded. */
  DUNNING_CHARGE_REVERSAL = 'dunning_charge_reversal',
}

/** Settlement kinds that collect dunning charges (not part of the invoice principal). */
export const DUNNING_CHARGE_SETTLEMENT_TYPES: SettlementType[] = [
  SettlementType.DEFAULT_INTEREST,
  SettlementType.DUNNING_CHARGE,
];

export const DUNNING_CHARGE_REVERSAL_SETTLEMENT_TYPES: SettlementType[] = [
  SettlementType.INTEREST_REVERSAL,
  SettlementType.DUNNING_CHARGE_REVERSAL,
];

export const BALANCE_REDUCING_SETTLEMENT_TYPES: SettlementType[] = [
  SettlementType.PAYMENT,
  SettlementType.CREDIT,
  SettlementType.WRITE_OFF,
  SettlementType.DISCOUNT,
  SettlementType.CREDIT_TRANSFER_IN,
  SettlementType.INTEREST_REVERSAL,
  SettlementType.DUNNING_CHARGE_REVERSAL,
];

export const BALANCE_INCREASING_SETTLEMENT_TYPES: SettlementType[] = [
  SettlementType.PAYMENT_REVERSAL,
  SettlementType.REFUND,
  SettlementType.WRITE_OFF_REVERSAL,
  SettlementType.CREDIT_TRANSFER_OUT,
  SettlementType.DEFAULT_INTEREST,
  SettlementType.DUNNING_CHARGE,
];

/** Where a settlement came from. */
export enum SettlementSource {
  PROCESSOR_WEBHOOK = 'processor_webhook',
  AUTO_CHARGE = 'auto_charge',
  MANUAL = 'manual',
  BANK_MATCH = 'bank_match',
  PROCESSOR_SYNC = 'processor_sync',
  CREDIT_DOCUMENT = 'credit_document',
  CUSTOMER_CREDIT = 'customer_credit',
  PROMOTIONAL = 'promotional',
  MIGRATION = 'migration',
  /** Dunning charges allocated from an overpaying payment. */
  DUNNING = 'dunning',
  /** Recovered by a collection agency (payout recorded by an admin or reported by the provider). */
  COLLECTION = 'collection',
}
