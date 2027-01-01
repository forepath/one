import { toDateString } from '@forepath/shared/backend';

import { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { CustomerType } from '../constants/customer-type.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { VatIdValidationStatus } from '../constants/vat-id-validation.constants';
import { DunningStatus } from '../dunning/constants/dunning.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { AccountSecuritySummary } from '../repositories/account-security.repository';
import { hasUsablePaymentMethod } from '../utils/payment-method.utils';

import {
  ACCOUNT_CHECK_STATES,
  type AccountCheck,
  type AccountCheckState,
  type AccountStanding,
  type AccountStandingStep,
} from './account-standing.types';

export interface AccountStandingFacts {
  now: Date;
  profile: CustomerProfileEntity | null;
  profileComplete: boolean;
  hasDeliveryAddress: boolean;
  account: AccountSecuritySummary | null;
  unusedBackupCodes: number;
  /** The customer's open invoices, due or not. */
  openInvoices: readonly InvoiceEntity[];
  supportsAutoPayment: boolean;
}

const STEP_OF: Record<AccountCheckState, AccountStandingStep> = {
  ok: 'very_good',
  recommended: 'good',
  attention: 'needs_attention',
  action: 'action_needed',
};

/**
 * How well the account stands, by the worst check. These rules are the customer's own and complete: nothing else moves
 * the step. They are independent of the internal trust score, which must not show through here.
 */
export function accountStanding(facts: AccountStandingFacts): AccountStanding {
  const checks = [
    invoicesCheck(facts),
    billingProfileCheck(facts),
    vatIdCheck(facts),
    twoFactorCheck(facts),
    emailCheck(facts),
    autoPaymentCheck(facts),
    deliveryAddressCheck(facts),
  ]
    .filter((check) => check !== null)
    .sort((a, b) => rank(b.state) - rank(a.state));

  return { step: STEP_OF[checks[0].state], checks };
}

function rank(state: AccountCheckState): number {
  return ACCOUNT_CHECK_STATES.indexOf(state);
}

function billingProfileCheck({ profileComplete }: AccountStandingFacts): AccountCheck {
  return profileComplete
    ? { id: 'billing_profile', state: 'ok' }
    : { id: 'billing_profile', state: 'attention', reason: 'incomplete' };
}

function deliveryAddressCheck({ hasDeliveryAddress }: AccountStandingFacts): AccountCheck {
  return hasDeliveryAddress
    ? { id: 'delivery_address', state: 'ok' }
    : { id: 'delivery_address', state: 'recommended', reason: 'missing' };
}

/** Only accounts that sign in here: the second factor of external sign-ins belongs to their provider. */
function twoFactorCheck({ account, unusedBackupCodes }: AccountStandingFacts): AccountCheck | null {
  if (!account || account.externalProvider) return null;

  if (!account.twoFactorEnabled) return { id: 'two_factor', state: 'attention', reason: 'off' };

  if (!account.totpEnabled && account.webauthnCredentialCount === 0) {
    return { id: 'two_factor', state: 'recommended', reason: 'email_codes_only' };
  }

  return unusedBackupCodes === 0
    ? { id: 'two_factor', state: 'recommended', reason: 'no_backup_codes' }
    : { id: 'two_factor', state: 'ok' };
}

function emailCheck({ account }: AccountStandingFacts): AccountCheck | null {
  if (!account || account.externalProvider) return null;

  return account.emailConfirmedAt
    ? { id: 'email', state: 'ok' }
    : { id: 'email', state: 'attention', reason: 'unconfirmed' };
}

/** Businesses that entered a VAT ID; having none is no fault. */
function vatIdCheck({ profile }: AccountStandingFacts): AccountCheck | null {
  if (profile?.customerType !== CustomerType.BUSINESS || !profile.vatId?.trim()) return null;

  switch (profile.vatIdValidationStatus) {
    case VatIdValidationStatus.VALID:
      return { id: 'vat_id', state: 'ok' };
    case VatIdValidationStatus.INVALID:
      return { id: 'vat_id', state: 'attention', reason: 'invalid' };
    default:
      return { id: 'vat_id', state: 'recommended', reason: 'pending' };
  }
}

/** Open invoices that are not due yet are in order (unlike in the trust score, which counts every open one). */
function invoicesCheck({ openInvoices, now }: AccountStandingFacts): AccountCheck {
  const unpaid = openInvoices.filter((invoice) => Number(invoice.balanceDue) > 0);
  const inCollection = unpaid.filter((invoice) => invoice.dunningStatus === DunningStatus.IN_COLLECTION);

  if (inCollection.length > 0) {
    return { id: 'invoices', state: 'action', reason: 'in_collection', count: inCollection.length };
  }

  // A case is opened for every overdue invoice; the customer only knows of it from the first notice on.
  const reminded = unpaid.filter(
    (invoice) =>
      (invoice.dunningStatus === DunningStatus.ACTIVE || invoice.dunningStatus === DunningStatus.PAUSED) &&
      Number(invoice.dunningLevel ?? 0) > 0,
  );

  if (reminded.length > 0) return { id: 'invoices', state: 'action', reason: 'reminded', count: reminded.length };

  const today = now.toISOString().slice(0, 10);
  const overdue = unpaid.filter((invoice) => {
    const dueDate = toDateString(invoice.dueDate);

    return invoice.status === InvoiceStatus.OVERDUE || (dueDate !== null && dueDate < today);
  });

  return overdue.length > 0
    ? { id: 'invoices', state: 'attention', reason: 'overdue', count: overdue.length }
    : { id: 'invoices', state: 'ok' };
}

/** Same condition as the auto-billing section of the billing profile: payment provider and complete profile. */
function autoPaymentCheck(facts: AccountStandingFacts): AccountCheck | null {
  const { profile, openInvoices } = facts;

  if (!facts.supportsAutoPayment || !profile || !facts.profileComplete) return null;

  const notCollected = openInvoices.filter(
    (invoice) => invoice.autoPaymentStatus === AutoPaymentStatus.EXHAUSTED && Number(invoice.balanceDue) > 0,
  );

  if (notCollected.length > 0) {
    return { id: 'auto_payment', state: 'action', reason: 'not_collected', count: notCollected.length };
  }

  if (!profile.autoBillingEnabled) return { id: 'auto_payment', state: 'recommended', reason: 'off' };

  return hasUsablePaymentMethod(profile)
    ? { id: 'auto_payment', state: 'ok' }
    : { id: 'auto_payment', state: 'attention', reason: 'no_payment_method' };
}
