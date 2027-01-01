/** `recommended` is optional, `attention` should be looked at, `action` needs the customer now. */
export type AccountCheckState = 'ok' | 'recommended' | 'attention' | 'action';

/** The worst state among the checks. */
export type AccountStandingStep = 'very_good' | 'good' | 'needs_attention' | 'action_needed';

export type AccountCheckId =
  | 'billing_profile'
  | 'delivery_address'
  | 'two_factor'
  | 'email'
  | 'vat_id'
  | 'invoices'
  | 'auto_payment';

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
  /** Absent for checks that are in order. */
  reason?: AccountCheckReason;
  /** Invoices the reason is about. */
  count?: number;
}

export interface CustomerAccountStanding {
  step: AccountStandingStep;
  /** Worst first. */
  checks: AccountCheck[];
}
