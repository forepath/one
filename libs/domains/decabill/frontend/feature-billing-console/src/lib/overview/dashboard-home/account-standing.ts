import type {
  AccountCheck,
  AccountCheckId,
  AccountCheckReason,
  AccountCheckState,
  AccountStandingStep,
  CustomerAccountStanding,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcStepGaugeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

export interface AccountStandingRow {
  id: AccountCheckId;
  icon: string;
  label: string;
  /** Why the check is not in order; empty otherwise. */
  reason: string;
  /** Label and reason, for the title of the shortened row. */
  title: string;
  state: FpcTableState;
  link: string;
  queryParams: Record<string, string> | null;
}

export interface AccountStandingView {
  /** Position in the gauge, 1 = lowest. */
  step: number;
  stepLabel: string;
  tone: FpcStepGaugeTone;
  summary: string;
  rows: AccountStandingRow[];
}

interface CheckPresenter {
  icon: string;
  label: string;
  link: string;
  queryParams?: Record<string, string>;
}

const PROFILE = { link: '/orders/subscriptions', queryParams: { profile: 'true' } };
const ACTION_NEEDED = $localize`:@@featureOverview-standingActionNeeded:Action needed`;
const NEEDS_ATTENTION = $localize`:@@featureOverview-standingNeedsAttention:Needs attention`;
const STEPS: Record<AccountStandingStep, Pick<AccountStandingView, 'step' | 'stepLabel' | 'tone'>> = {
  action_needed: { step: 1, stepLabel: ACTION_NEEDED, tone: 'danger' },
  needs_attention: { step: 2, stepLabel: NEEDS_ATTENTION, tone: 'warning' },
  good: { step: 3, stepLabel: $localize`:@@featureOverview-standingGood:Good`, tone: 'success' },
  very_good: { step: 4, stepLabel: $localize`:@@featureOverview-standingVeryGood:Very good`, tone: 'success' },
};
const STATES: Record<AccountCheckState, FpcTableState> = {
  ok: { label: $localize`:@@featureOverview-standingOk:In order`, tone: 'success', icon: 'check-circle-fill' },
  recommended: {
    label: $localize`:@@featureOverview-standingRecommended:Recommended`,
    tone: 'neutral',
    icon: 'lightbulb',
  },
  attention: { label: NEEDS_ATTENTION, tone: 'warning', icon: 'exclamation-triangle-fill' },
  action: { label: ACTION_NEEDED, tone: 'danger', icon: 'exclamation-octagon-fill' },
};
const CHECKS: Record<AccountCheckId, CheckPresenter> = {
  billing_profile: {
    icon: 'person-vcard',
    label: $localize`:@@featureOverview-customerProfile:Billing profile`,
    ...PROFILE,
  },
  delivery_address: {
    icon: 'truck',
    label: $localize`:@@featureShop-deliveryAddress:Delivery address`,
    link: '/orders/subscriptions',
    queryParams: { deliveryAddresses: 'true' },
  },
  two_factor: {
    icon: 'shield-lock',
    label: $localize`:@@featureOverview-postureTwoFactor:Two-factor authentication`,
    link: '/settings/security',
  },
  email: {
    icon: 'envelope',
    label: $localize`:@@featureOverview-standingEmail:Email address`,
    link: '/settings/security',
  },
  vat_id: { icon: 'building', label: $localize`:@@featureOverview-standingVatId:VAT ID`, ...PROFILE },
  invoices: {
    icon: 'receipt',
    label: $localize`:@@featureOverview-standingInvoices:Invoices`,
    link: '/invoices',
  },
  auto_payment: {
    icon: 'credit-card',
    label: $localize`:@@featureSubscriptions-autoBillingHeading:Auto-billing`,
    ...PROFILE,
  },
};
const REASONS: Record<AccountCheckReason, (count: number) => string> = {
  incomplete: () => $localize`:@@featureOverview-standingIncomplete:Not complete yet`,
  missing: () => $localize`:@@featureOverview-standingMissing:Not added yet`,
  off: () => $localize`:@@featureOverview-postureOff:Off`,
  email_codes_only: () => $localize`:@@featureOverview-postureTwoFactorEmail:Email codes only`,
  no_backup_codes: () => $localize`:@@featureOverview-postureNoBackupCodes:On, no backup codes left`,
  unconfirmed: () => $localize`:@@featureOverview-standingUnconfirmed:Not confirmed yet`,
  invalid: () => $localize`:@@featureOverview-standingInvalid:Could not be confirmed`,
  pending: () => $localize`:@@featureOverview-standingPending:Being checked`,
  overdue: (count) => $localize`:@@featureOverview-standingOverdue:${count}:count: overdue`,
  reminded: (count) => $localize`:@@featureOverview-standingReminded:${count}:count: with a payment reminder`,
  in_collection: (count) => $localize`:@@featureOverview-standingInCollection:${count}:count: with a collection agency`,
  no_payment_method: () => $localize`:@@featureOverview-standingNoPaymentMethod:No payment method`,
  not_collected: (count) => $localize`:@@featureOverview-standingNotCollected:${count}:count: not collected`,
};

/** Wording and links of the account standing; the server decides on step, states and order. */
export function accountStandingView({ step, checks }: CustomerAccountStanding): AccountStandingView {
  return { ...STEPS[step], summary: summaryOf(checks), rows: checks.map(rowOf) };
}

function rowOf(check: AccountCheck): AccountStandingRow {
  const { icon, label, link, queryParams } = CHECKS[check.id];
  const reason = check.reason ? REASONS[check.reason](check.count ?? 1) : '';

  return {
    id: check.id,
    icon,
    label,
    reason,
    title: reason ? `${label}: ${reason}` : label,
    state: STATES[check.state],
    // An invoice that could not be collected is paid there, not in the billing profile.
    link: check.reason === 'not_collected' ? CHECKS.invoices.link : link,
    queryParams: check.reason === 'not_collected' ? null : (queryParams ?? null),
  };
}

/** Counts the worst state only: that is what the step stands for. */
function summaryOf(checks: readonly AccountCheck[]): string {
  const count = (state: AccountCheckState) => checks.filter((check) => check.state === state).length;
  const action = count('action');
  const attention = count('attention');
  // A running check is nothing the customer can act on.
  const recommended = checks.filter((check) => check.state === 'recommended' && check.reason !== 'pending').length;

  if (action > 0) {
    return action === 1
      ? $localize`:@@featureOverview-standingActionOne:1 item needs your action`
      : $localize`:@@featureOverview-standingActionMany:${action}:count: items need your action`;
  }

  if (attention > 0) {
    return attention === 1
      ? $localize`:@@featureOverview-standingAttentionOne:1 item to check`
      : $localize`:@@featureOverview-standingAttentionMany:${attention}:count: items to check`;
  }

  if (recommended > 0) {
    return recommended === 1
      ? $localize`:@@featureOverview-standingRecommendedOne:1 recommendation`
      : $localize`:@@featureOverview-standingRecommendedMany:${recommended}:count: recommendations`;
  }

  return $localize`:@@featureOverview-standingAllOk:Nothing to do`;
}
