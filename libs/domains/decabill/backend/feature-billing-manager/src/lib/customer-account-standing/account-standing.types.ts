/** Worst last. */
export const ACCOUNT_CHECK_STATES = ['ok', 'recommended', 'attention', 'action'] as const;

export type AccountCheckState = (typeof ACCOUNT_CHECK_STATES)[number];

export type AccountStandingStep = 'very_good' | 'good' | 'needs_attention' | 'action_needed';

export type AccountCheckId =
  | 'billing_profile'
  | 'delivery_address'
  | 'two_factor'
  | 'email'
  | 'vat_id'
  | 'invoices'
  | 'auto_payment';

/** What a client words; none for checks that are in order. */
export type AccountCheckReason =
  | 'incomplete'
  | 'missing'
  | 'off'
  | 'email_codes_only'
  | 'no_backup_codes'
  | 'unconfirmed'
  | 'invalid'
  | 'pending'
  | 'overdue'
  | 'reminded'
  | 'in_collection'
  | 'no_payment_method'
  | 'not_collected';

export interface AccountCheck {
  id: AccountCheckId;
  state: AccountCheckState;
  reason?: AccountCheckReason;
  /** Invoices the reason is about. */
  count?: number;
}

export interface AccountStanding {
  step: AccountStandingStep;
  /** Worst first. */
  checks: AccountCheck[];
}
