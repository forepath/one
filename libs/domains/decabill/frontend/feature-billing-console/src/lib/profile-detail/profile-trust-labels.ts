import type { CustomerTrustLevel } from '@forepath/decabill/frontend/data-access-billing-console';

export { getCustomerTrustLevelLabel as profileTrustLevelLabel } from '../billing-status-labels';

/**
 * Localized trust factor labels by factor id (the backend label is the English fallback for factors added by
 * external providers).
 */
const FACTOR_LABELS: Record<string, string> = {
  base_score: $localize`:@@featureProfileTrust-factor-base_score:Base score`,
  profile_complete: $localize`:@@featureProfileTrust-factor-profile_complete:Complete billing profile`,
  active_or_past_subscription: $localize`:@@featureProfileTrust-factor-active_or_past_subscription:Subscription history`,
  multi_period_tenure: $localize`:@@featureProfileTrust-factor-multi_period_tenure:Multi-period tenure`,
  on_time_payments: $localize`:@@featureProfileTrust-factor-on_time_payments:On-time payments`,
  auto_billing_ready: $localize`:@@featureProfileTrust-factor-auto_billing_ready:Auto-billing ready`,
  no_withdrawal: $localize`:@@featureProfileTrust-factor-no_withdrawal:No withdrawals recorded`,
  overdue_invoices: $localize`:@@featureProfileTrust-factor-overdue_invoices:Open or overdue invoices`,
  dunning_level: $localize`:@@featureProfileTrust-factor-dunning_level:Dunning in progress`,
  collection_cases: $localize`:@@featureProfileTrust-factor-collection_cases:Handed over to collection`,
  failed_payments: $localize`:@@featureProfileTrust-factor-failed_payments:Failed payments`,
  auto_payment_exhausted: $localize`:@@featureProfileTrust-factor-auto_payment_exhausted:Auto-payment exhausted`,
  product_withdrawal: $localize`:@@featureProfileTrust-factor-product_withdrawal:Withdrawal recorded`,
  backorder_failures: $localize`:@@featureProfileTrust-factor-backorder_failures:Backorder failures`,
  vat_id_invalid: $localize`:@@featureProfileTrust-factor-vat_id_invalid:VAT ID invalid`,
  account_two_factor_enabled: $localize`:@@featureProfileTrust-factor-account_two_factor_enabled:Two-factor authentication`,
  account_email_confirmed: $localize`:@@featureProfileTrust-factor-account_email_confirmed:Email confirmed`,
  account_email_unconfirmed: $localize`:@@featureProfileTrust-factor-account_email_unconfirmed:Email unconfirmed`,
  account_failed_sign_ins: $localize`:@@featureProfileTrust-factor-account_failed_sign_ins:Repeated failed sign-ins`,
  account_locked: $localize`:@@featureProfileTrust-factor-account_locked:Account locked`,
  supplier_profile_complete: $localize`:@@featureProfileTrust-factor-supplier_profile_complete:Complete supplier profile`,
  supplier_vat_id_validated: $localize`:@@featureProfileTrust-factor-supplier_vat_id_validated:VAT ID validated`,
  supplier_contract_on_file: $localize`:@@featureProfileTrust-factor-supplier_contract_on_file:Contract on file`,
  supplier_tenure: $localize`:@@featureProfileTrust-factor-supplier_tenure:Established supplier`,
  supplier_documented_invoices: $localize`:@@featureProfileTrust-factor-supplier_documented_invoices:Documented invoices`,
  supplier_vat_id_invalid: $localize`:@@featureProfileTrust-factor-supplier_vat_id_invalid:VAT ID invalid`,
  supplier_identity_mismatch: $localize`:@@featureProfileTrust-factor-supplier_identity_mismatch:Identity mismatch on invoices`,
  supplier_voided_invoices: $localize`:@@featureProfileTrust-factor-supplier_voided_invoices:Voided invoices`,
  supplier_undocumented_invoices: $localize`:@@featureProfileTrust-factor-supplier_undocumented_invoices:Invoices without document`,
  employee_profile_complete: $localize`:@@featureProfileTrust-factor-employee_profile_complete:Complete employee profile`,
  employee_hourly_rate_set: $localize`:@@featureProfileTrust-factor-employee_hourly_rate_set:Internal hourly rate set`,
  employee_regular_time_tracking: $localize`:@@featureProfileTrust-factor-employee_regular_time_tracking:Regular time tracking`,
  employee_licence_valid: $localize`:@@featureProfileTrust-factor-employee_licence_valid:Driving licence checked`,
  employee_licence_issue: $localize`:@@featureProfileTrust-factor-employee_licence_issue:Driving licence issue`,
  employee_accidents: $localize`:@@featureProfileTrust-factor-employee_accidents:Accidents`,
  employee_incomplete_trips: $localize`:@@featureProfileTrust-factor-employee_incomplete_trips:Incomplete logbook trips`,
};

export function profileTrustFactorLabel(factor: { id: string; label: string }): string {
  return FACTOR_LABELS[factor.id] ?? factor.label;
}

/** Count behind a factor (`metadata.count` / `months` / `level`), shown next to the localized label. */
export function profileTrustFactorCount(factor: { metadata?: Record<string, unknown> }): number | null {
  const meta = factor.metadata ?? {};

  for (const key of ['count', 'months', 'level']) {
    if (typeof meta[key] === 'number') return meta[key] as number;
  }

  return null;
}

export function profileTrustBadgeColor(
  level: CustomerTrustLevel | null | undefined,
): 'success' | 'warning' | 'danger' | 'secondary' {
  return level === 'green' ? 'success' : level === 'yellow' ? 'warning' : level === 'red' ? 'danger' : 'secondary';
}
