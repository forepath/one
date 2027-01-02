/** Account classes (drive statement placement, normal balance and year-end closing). */
export const AccountingAccountType = {
  ASSET: 'asset',
  LIABILITY: 'liability',
  EQUITY: 'equity',
  REVENUE: 'revenue',
  EXPENSE: 'expense',
  /** Statistical / carry-forward accounts (e.g. DATEV 9000 Saldenvorträge); excluded from statements. */
  STATISTICAL: 'statistical',
} as const;

export type AccountingAccountType = (typeof AccountingAccountType)[keyof typeof AccountingAccountType];

/**
 * System roles let posting rules find accounts independent of the chart's numbering. A chart assigns each role to
 * exactly one account (roles are optional per chart; posting fails with a clear error when a needed role is unmapped).
 */
export const AccountingAccountRole = {
  RECEIVABLES: 'receivables',
  PAYABLES: 'payables',
  BANK: 'bank',
  CASH: 'cash',
  CASH_IN_TRANSIT: 'cash_in_transit',
  PROCESSOR_CLEARING: 'processor_clearing',
  CUSTOMER_PREPAYMENTS: 'customer_prepayments',
  REVENUE_STANDARD: 'revenue_standard',
  REVENUE_REDUCED: 'revenue_reduced',
  REVENUE_TAX_FREE: 'revenue_tax_free',
  REVENUE_EU_REVERSE_CHARGE: 'revenue_eu_reverse_charge',
  REVENUE_OSS: 'revenue_oss',
  REVENUE_THIRD_COUNTRY: 'revenue_third_country',
  REVENUE_REDUCTIONS: 'revenue_reductions',
  CASH_DISCOUNTS_GRANTED: 'cash_discounts_granted',
  CASH_DISCOUNTS_RECEIVED: 'cash_discounts_received',
  VAT_OUTPUT_STANDARD: 'vat_output_standard',
  VAT_OUTPUT_REDUCED: 'vat_output_reduced',
  VAT_OUTPUT_OSS: 'vat_output_oss',
  VAT_OUTPUT_REVERSE_CHARGE: 'vat_output_reverse_charge',
  VAT_INPUT_STANDARD: 'vat_input_standard',
  VAT_INPUT_REDUCED: 'vat_input_reduced',
  VAT_INPUT_REVERSE_CHARGE: 'vat_input_reverse_charge',
  VAT_PREPAYMENTS: 'vat_prepayments',
  VAT_SETTLEMENT: 'vat_settlement',
  EXPENSE_DEFAULT: 'expense_default',
  EXPENSE_REVERSE_CHARGE_EU: 'expense_reverse_charge_eu',
  EXPENSE_REVERSE_CHARGE_THIRD_COUNTRY: 'expense_reverse_charge_third_country',
  PAYMENT_FEES: 'payment_fees',
  BAD_DEBT: 'bad_debt',
  /** Default interest received on overdue invoices (VAT-free). */
  DEFAULT_INTEREST_INCOME: 'default_interest_income',
  /** Dunning flat fee / documented dunning costs received (VAT-free damages). */
  DUNNING_CHARGES_INCOME: 'dunning_charges_income',
  /** Commission retained by collection agencies. */
  COLLECTION_COSTS: 'collection_costs',
  /** Running vehicle costs (fuel, charging) of fleet fuel entries without a supplier invoice. */
  VEHICLE_COSTS: 'vehicle_costs',
  INVENTORY: 'inventory',
  COST_OF_GOODS_SOLD: 'cost_of_goods_sold',
  FIXED_ASSETS: 'fixed_assets',
  LOW_VALUE_ASSETS: 'low_value_assets',
  ASSET_POOL: 'asset_pool',
  DEPRECIATION: 'depreciation',
  ASSET_DISPOSAL_GAIN: 'asset_disposal_gain',
  ASSET_DISPOSAL_LOSS: 'asset_disposal_loss',
  FX_GAIN: 'fx_gain',
  FX_LOSS: 'fx_loss',
  ROUNDING: 'rounding',
  SUSPENSE: 'suspense',
  OWNER_DRAWINGS: 'owner_drawings',
  OWNER_CONTRIBUTIONS: 'owner_contributions',
  RETAINED_EARNINGS: 'retained_earnings',
  ANNUAL_RESULT: 'annual_result',
  OPENING_BALANCE: 'opening_balance',
  OPENING_BALANCE_RECEIVABLES: 'opening_balance_receivables',
  OPENING_BALANCE_PAYABLES: 'opening_balance_payables',
} as const;

export type AccountingAccountRole = (typeof AccountingAccountRole)[keyof typeof AccountingAccountRole];

/** Tax code kinds drive VAT account selection and VAT return boxes. */
export const TaxCodeKind = {
  OUTPUT: 'output',
  INPUT: 'input',
  /** Recipient owes VAT (§13b): input and output in one posting. */
  REVERSE_CHARGE: 'reverse_charge',
  /** Non-taxable / exempt supplies reported in a box without tax. */
  EXEMPT: 'exempt',
} as const;

export type TaxCodeKind = (typeof TaxCodeKind)[keyof typeof TaxCodeKind];

/**
 * Canonical tax codes every template should define (posting rules pick them from the frozen invoice tax snapshot).
 * Templates may add more (custom rates, country specifics); admins can edit all of them.
 */
export const CanonicalTaxCode = {
  /** Domestic standard rate (DE 19 %, FR 20 %, …). */
  OUT_STANDARD: 'OUT_STD',
  /** Domestic reduced rate (DE 7 %, FR 10 % / 5.5 %, …). */
  OUT_REDUCED: 'OUT_RED',
  /** Second reduced rate where a country has one. */
  OUT_REDUCED_2: 'OUT_RED2',
  /** Tax-free with input VAT deduction (exports of goods, intra-EU goods supplies). */
  OUT_ZERO: 'OUT_ZERO',
  /** EU B2B services, recipient owes VAT (DE Kz 21 + ZM). */
  OUT_EU_REVERSE_CHARGE: 'OUT_EU_RC',
  /** EU B2C e-services taxed in the customer's member state (OSS return). Rate comes from the document line. */
  OUT_OSS: 'OUT_OSS',
  /** Services to third countries, place of supply abroad (DE Kz 45). */
  OUT_EXPORT_SERVICES: 'OUT_EXPORT',
  /** Not taxable here for other reasons (non-EU issuer selling into the EU, …). */
  OUT_NON_TAXABLE: 'OUT_NONTAX',
  /** Input VAT, standard rate. */
  IN_STANDARD: 'IN_STD',
  /** Input VAT, reduced rate. */
  IN_REDUCED: 'IN_RED',
  /** Purchases without VAT (small suppliers, exempt services). */
  IN_NONE: 'IN_NONE',
  /** Services from EU suppliers, reverse charge (DE §13b: Kz 46/47 + 67). */
  RC_EU_SERVICES: 'RC_EU_SRV',
  /** Services from non-EU suppliers, reverse charge (DE §13b: Kz 84/85 + 67). */
  RC_THIRD_COUNTRY: 'RC_3RD_SRV',
} as const;

export type CanonicalTaxCode = (typeof CanonicalTaxCode)[keyof typeof CanonicalTaxCode];
