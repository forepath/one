import {
  isBillingServerOff,
  isBillingServerOnline,
  type CustomerServiceListItem,
  type ServerInfoResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import {
  getActiveStatusLabel,
  getBackorderStatusBadgeTone,
  getBackorderStatusLabel,
  getCustomerTrustLevelLabel,
  getInvoiceStatusBadgeTone,
  getInvoiceStatusLabel,
  getOfferStatusBadgeTone,
  getOfferStatusLabel,
  getProfileCompleteLabel,
  getPromotionRedemptionStatusLabel,
  getProjectStatusLabel,
  getProjectTimeEntryBillingStatusLabel,
  getProvisioningStatusBadgeTone,
  getProvisioningStatusLabel,
  getSubscriptionStatusBadgeTone,
  getSubscriptionStatusLabel,
} from '../billing-status-labels';
import { getDunningStatusIcon, getDunningStatusLabel, getDunningStatusTone } from '../dunning/dunning-labels';

/** State-column values (icon + tone + readable label) of the Decabill tables. */
export function subscriptionState(status: string | null | undefined): FpcTableState {
  const icons: Record<string, string> = {
    active: 'check-circle-fill',
    pending_backorder: 'hourglass-split',
    pending_confirmation: 'hourglass-split',
    pending_cancel: 'calendar-x',
    pending_withdrawal: 'arrow-counterclockwise',
    pending_instant_cancel: 'x-octagon-fill',
    pending_config_change: 'arrow-repeat',
    canceled: 'slash-circle',
  };

  return {
    label: getSubscriptionStatusLabel(status),
    tone: getSubscriptionStatusBadgeTone(status),
    icon: icons[status ?? ''],
  };
}

/**
 * `unsent`: finalized but not emailed to the customer yet (issued silently, or voided without sending the credit
 * note); the label says so and the icon changes, the tone stays the status tone.
 */
export function invoiceState(
  status: string | null | undefined,
  options: { unsent?: boolean; heldForOffer?: boolean } = {},
): FpcTableState {
  const icons: Record<string, string> = {
    draft: 'pencil-square',
    issued: 'send',
    partially_paid: 'pie-chart',
    paid: 'check-circle-fill',
    overdue: 'exclamation-octagon-fill',
    void: 'slash-circle',
    credited: 'receipt-cutoff',
    written_off: 'x-circle',
  };

  if (options.heldForOffer) {
    // Draft held for an accepted offer (`delayed` / `manual` invoicing): issued on its release date or by an admin.
    return {
      label: $localize`:@@featureBilling-invoiceStatusHeld:Held for offer`,
      tone: 'info',
      icon: 'hourglass-split',
    };
  }

  if (options.unsent) {
    return {
      label: $localize`:@@featureBilling-invoiceStatusUnsent:${getInvoiceStatusLabel(status)}:status: (not sent)`,
      tone: getInvoiceStatusBadgeTone(status),
      icon: 'send-slash',
    };
  }

  return { label: getInvoiceStatusLabel(status), tone: getInvoiceStatusBadgeTone(status), icon: icons[status ?? ''] };
}

export function projectState(status: string | null | undefined): FpcTableState {
  return status === 'active'
    ? { label: getProjectStatusLabel(status), tone: 'success', icon: 'check-circle-fill' }
    : status === 'archived'
      ? { label: getProjectStatusLabel(status), tone: 'neutral', icon: 'archive' }
      : { label: getProjectStatusLabel(status), tone: 'neutral' };
}

export function timeEntryBillingState(isBilled: boolean): FpcTableState {
  return isBilled
    ? { label: getProjectTimeEntryBillingStatusLabel(true), tone: 'success', icon: 'receipt' }
    : { label: getProjectTimeEntryBillingStatusLabel(false), tone: 'neutral', icon: 'receipt-cutoff' };
}

export function provisioningState(status: string | null | undefined): FpcTableState {
  return { label: getProvisioningStatusLabel(status), tone: getProvisioningStatusBadgeTone(status) };
}

/** Power state of a server at its provider. */
export function serverRunState(info: Pick<ServerInfoResponse, 'status' | 'metadata'>): FpcTableState {
  if (isBillingServerOnline(info)) {
    return { label: $localize`:@@featureOverview-serverStatusOnline:Online`, tone: 'success', icon: 'play-fill' };
  }

  if (isBillingServerOff(info)) {
    return { label: $localize`:@@featureOverview-serverStatusOff:Stopped`, tone: 'danger', icon: 'stop-fill' };
  }

  return {
    label: $localize`:@@featureOverview-serverStatusUpdatingLabel:Updating`,
    tone: 'info',
    icon: 'hourglass-split',
  };
}

/** One state per service: suspended, setting up / failed, power state, or active (domains, state not known yet). */
export function customerServiceState(
  service: Pick<CustomerServiceListItem, 'suspended' | 'provisioningStatus' | 'serverInfo'>,
): FpcTableState & { icon: string } {
  if (service.suspended) return { icon: 'pause-circle-fill', ...suspendedState() };

  if (service.provisioningStatus === 'active' && service.serverInfo) {
    return { icon: 'hourglass-split', ...serverRunState(service.serverInfo) };
  }

  const icons = { pending: 'hourglass-split', failed: 'exclamation-triangle-fill', active: 'check-circle-fill' };

  return {
    ...provisioningState(service.provisioningStatus),
    icon: icons[service.provisioningStatus] ?? 'question-circle',
  };
}

export function backorderState(status: string | null | undefined): FpcTableState {
  return { label: getBackorderStatusLabel(status), tone: getBackorderStatusBadgeTone(status) };
}

/** Catalog entries (meters, add-ons, plans, service types, …) that can be switched on / off. */
export function activeState(isActive: boolean): FpcTableState {
  return isActive
    ? { label: getActiveStatusLabel(true), tone: 'success', icon: 'check-circle-fill' }
    : { label: getActiveStatusLabel(false), tone: 'neutral', icon: 'pause-circle' };
}

/** Customer trust traffic light (green / yellow / red; unscored = neutral). */
export function trustState(level: string | null | undefined): FpcTableState {
  const label = getCustomerTrustLevelLabel(level);

  switch (level) {
    case 'green':
      return { label, tone: 'success', icon: 'shield-check' };
    case 'yellow':
      return { label, tone: 'warning', icon: 'shield-exclamation' };
    case 'red':
      return { label, tone: 'danger', icon: 'shield-x' };
    default:
      return { label, tone: 'neutral', icon: 'shield' };
  }
}

/** Billing / supplier profile completeness. */
export function profileCompleteState(isComplete: boolean): FpcTableState {
  return isComplete
    ? { label: getProfileCompleteLabel(true), tone: 'success', icon: 'check-circle-fill' }
    : { label: getProfileCompleteLabel(false), tone: 'warning', icon: 'clock' };
}

/** Promotion redemption state (active / exhausted / expired / cancelled). */
export function redemptionState(status: string | null | undefined): FpcTableState {
  const label = getPromotionRedemptionStatusLabel(status);

  switch (status) {
    case 'active':
      return { label, tone: 'success', icon: 'check-circle-fill' };
    case 'exhausted':
      return { label, tone: 'neutral', icon: 'check-all' };
    case 'expired':
      return { label, tone: 'warning', icon: 'clock-history' };
    case 'cancelled':
      return { label, tone: 'neutral', icon: 'x-circle' };
    default:
      return { label, tone: 'neutral' };
  }
}

/** Offer state (draft / pending response / accepted / declined / expired / revoked). */
/** `unsent`: archived without emailing the customer yet (like invoices: the label says so and the icon changes). */
export function offerState(status: string | null | undefined, options: { unsent?: boolean } = {}): FpcTableState {
  if (options.unsent) {
    return {
      label: $localize`:@@featureOffers-statusArchivedUnsent:${getOfferStatusLabel(status)}:status: (not sent)`,
      tone: getOfferStatusBadgeTone(status),
      icon: 'send-slash',
    };
  }

  const icons: Record<string, string> = {
    draft: 'pencil-square',
    archived: 'hourglass-split',
    accepted: 'check-circle-fill',
    declined: 'x-circle',
    expired: 'calendar-x',
    revoked: 'slash-circle',
  };

  return { label: getOfferStatusLabel(status), tone: getOfferStatusBadgeTone(status), icon: icons[status ?? ''] };
}

/** Dunning case status ("In dunning", "Paused", "In collection", "Closed"); null without dunning. The level is shown separately. */
export function dunningState(status: string | null | undefined): FpcTableState | null {
  if (!status) return null;

  return {
    label: getDunningStatusLabel(status),
    tone: getDunningStatusTone(status),
    icon: getDunningStatusIcon(status),
  };
}

/** Suspended service (customer actions blocked until an admin lifts the suspension or the invoices are paid). */
export function suspendedState(): FpcTableState {
  return { label: $localize`:@@featureBilling-serviceSuspended:Suspended`, tone: 'danger', icon: 'pause-circle-fill' };
}
