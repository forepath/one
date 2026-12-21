import { CustomerTrustLevel } from './trust-score.types';

export const CUSTOMER_TRUST_SCORE_BASE = 100;
export const CUSTOMER_TRUST_SCORE_MIN = 0;
export const CUSTOMER_TRUST_SCORE_MAX = 200;
export const CUSTOMER_TRUST_SCORE_SNAPSHOT_TTL_MS = 60 * 60 * 1000;

export const CUSTOMER_TRUST_SCORE_THRESHOLDS: Record<CustomerTrustLevel, number> = {
  [CustomerTrustLevel.GREEN]: 120,
  [CustomerTrustLevel.YELLOW]: 70,
  [CustomerTrustLevel.RED]: 0,
};

/**
 * Scale shared by every profile kind (customers, suppliers, employees): same base, clamp, thresholds and TTL,
 * so a traffic light means the same everywhere.
 */
export const PROFILE_TRUST_SCORE_BASE = CUSTOMER_TRUST_SCORE_BASE;
export const PROFILE_TRUST_SCORE_MIN = CUSTOMER_TRUST_SCORE_MIN;
export const PROFILE_TRUST_SCORE_MAX = CUSTOMER_TRUST_SCORE_MAX;
export const PROFILE_TRUST_SCORE_SNAPSHOT_TTL_MS = CUSTOMER_TRUST_SCORE_SNAPSHOT_TTL_MS;
export const PROFILE_TRUST_SCORE_THRESHOLDS = CUSTOMER_TRUST_SCORE_THRESHOLDS;

export const CUSTOMER_TRUST_SCORE_FACTOR_CONFIG = {
  profileComplete: {
    id: 'profile_complete',
    points: 10,
  },
  activeOrPastSubscription: {
    id: 'active_or_past_subscription',
    points: 15,
  },
  multiPeriodTenure: {
    id: 'multi_period_tenure',
    points: 20,
  },
  onTimePayments: {
    id: 'on_time_payments',
    points: 5,
    cap: 5,
  },
  autoBillingReady: {
    id: 'auto_billing_ready',
    points: 10,
  },
  noWithdrawal: {
    id: 'no_withdrawal',
    points: 10,
  },
  overdueInvoices: {
    id: 'overdue_invoices',
    points: -15,
    cap: 5,
  },
  failedPayments: {
    id: 'failed_payments',
    points: -10,
    cap: 5,
  },
  autoPaymentExhausted: {
    id: 'auto_payment_exhausted',
    points: -20,
  },
  productWithdrawal: {
    id: 'product_withdrawal',
    points: -25,
  },
  backorderFailures: {
    id: 'backorder_failures',
    points: -5,
    cap: 3,
  },
  /** Per dunning level of the customer's most advanced open dunning case. */
  dunningLevel: {
    id: 'dunning_level',
    points: -5,
    cap: 3,
  },
  /** Per invoice handed over to collection (ever). */
  collectionCases: {
    id: 'collection_cases',
    points: -30,
    cap: 2,
  },
  /** Business customer whose VAT ID failed validation (same rule as for suppliers). */
  vatIdInvalid: {
    id: 'vat_id_invalid',
    points: -25,
  },
} as const;

/** Factors of the account behind customer and employee profiles (shared provider, same weights for both kinds). */
export const ACCOUNT_SECURITY_TRUST_FACTOR_CONFIG = {
  twoFactorEnabled: {
    id: 'account_two_factor_enabled',
    points: 10,
  },
  emailConfirmed: {
    id: 'account_email_confirmed',
    points: 5,
  },
  /** Email still unconfirmed after the grace period. */
  emailUnconfirmed: {
    id: 'account_email_unconfirmed',
    points: -10,
    graceDays: 7,
  },
  /** A sign-in factor currently sits at the backoff threshold of consecutive failures. */
  failedSignIns: {
    id: 'account_failed_sign_ins',
    points: -15,
    threshold: 5,
  },
  /** Locked accounts: points plus a level cap, so the score never leaves red while the lock lasts. */
  locked: {
    id: 'account_locked',
    points: -50,
    capLevel: CustomerTrustLevel.RED,
  },
} as const;

export const SUPPLIER_TRUST_SCORE_FACTOR_CONFIG = {
  profileComplete: {
    id: 'supplier_profile_complete',
    points: 10,
  },
  vatIdValidated: {
    id: 'supplier_vat_id_validated',
    points: 10,
  },
  contractOnFile: {
    id: 'supplier_contract_on_file',
    points: 10,
  },
  /** Supplier invoices issued in at least two distinct months. */
  tenure: {
    id: 'supplier_tenure',
    points: 20,
    minMonths: 2,
  },
  documentedInvoices: {
    id: 'supplier_documented_invoices',
    points: 5,
    cap: 5,
  },
  vatIdInvalid: {
    id: 'supplier_vat_id_invalid',
    points: -25,
  },
  /** VAT ID or country on an issued supplier invoice differs from the profile (classic supplier fraud signal). */
  identityMismatch: {
    id: 'supplier_identity_mismatch',
    points: -15,
    cap: 2,
  },
  voidedInvoices: {
    id: 'supplier_voided_invoices',
    points: -10,
    cap: 3,
  },
  undocumentedInvoices: {
    id: 'supplier_undocumented_invoices',
    points: -5,
    cap: 5,
  },
} as const;

export const EMPLOYEE_TRUST_SCORE_FACTOR_CONFIG = {
  profileComplete: {
    id: 'employee_profile_complete',
    points: 10,
  },
  hourlyRateSet: {
    id: 'employee_hourly_rate_set',
    points: 5,
  },
  /** Time recorded in at least `minMonths` of the last `windowMonths` calendar months. */
  regularTimeTracking: {
    id: 'employee_regular_time_tracking',
    points: 15,
    minMonths: 2,
    windowMonths: 3,
  },
  licenceValid: {
    id: 'employee_licence_valid',
    points: 10,
  },
  licenceIssue: {
    id: 'employee_licence_issue',
    points: -20,
  },
  /** Accidents as driver in the last 12 months. */
  accidents: {
    id: 'employee_accidents',
    points: -10,
    cap: 3,
    windowMonths: 12,
  },
  incompleteTrips: {
    id: 'employee_incomplete_trips',
    points: -5,
    cap: 3,
  },
} as const;
