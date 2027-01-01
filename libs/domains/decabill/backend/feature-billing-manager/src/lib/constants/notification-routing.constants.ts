import type { BillingEmailEventType } from '../email/billing-email-subject.constants';

/**
 * Custom notification routing: customer emails are classified into groups, and a customer profile can name a group
 * specific recipient (plus carbon copies) for each group. Resolution order of a routed email:
 * 1. the route of a customer reference the document carries (invoice based emails only, see
 *    `REFERENCE_ROUTED_EMAIL_EVENTS`; precedence order > contract > project > buyer),
 * 2. the profile's route of the email's group,
 * 3. the profile email,
 * 4. the account (login) email.
 * The level that supplies the recipient also supplies its carbon copies (levels 3 and 4 have none).
 */
export enum NotificationRoutingGroup {
  /** Invoices and credit notes. */
  INVOICING = 'invoicing',
  /** Payment confirmations, failed payments and dunning notices (also the email handed to the payment checkout). */
  PAYMENTS = 'payments',
  /** Offers, order confirmations and shipments. */
  SALES = 'sales',
  /** Renewals, price changes, cancellations and withdrawals of subscriptions. */
  CONTRACTS = 'contracts',
  /** Configuration changes, add-ons and access notices of running services. */
  SERVICE = 'service',
  /** Signature requests, reminders, signed documents and notices of documents (customer signers and recipients). */
  DOCUMENTS = 'documents',
}

export const NOTIFICATION_ROUTING_GROUPS: readonly NotificationRoutingGroup[] = Object.values(NotificationRoutingGroup);

/** Maximum number of carbon-copy addresses of one route (bounds the mail volume an account can trigger). */
export const NOTIFICATION_ROUTE_MAX_CC = 20;

/** Maximum length of one routed email address (same as the profile email column). */
export const NOTIFICATION_ROUTE_EMAIL_MAX_LENGTH = 255;

/** One route: the recipient and its carbon copies. */
export interface NotificationRoute {
  email: string;
  cc: string[];
}

/** Routes of a customer profile by group (groups without a route are absent). */
export type NotificationRouting = Partial<Record<NotificationRoutingGroup, NotificationRoute>>;

/** Emails that always go to their fixed recipient and are never rerouted. */
export const NON_ROUTABLE_EMAIL_EVENTS = [
  // The statutory withdrawal code is part of the identity check against the profile email.
  'withdrawal.confirmation_requested',
  // Sent to the tenant's collection agency, not to the customer.
  'collection_case.submitted',
  // Security notice about routing changes: always to the profile / account email.
  'customer_profile.notification_routing_changed',
  // Security alert (the SSH key was revealed): must reach the account owner, never a rerouted address.
  'subscription.ssh_access_granted',
  // Confirmation code of a signature: part of the signer's identity check, always to the party's own address.
  'document.signing_code',
  // Alert channels are the routing of alerts: always exactly to the address of the channel.
  'alert.channel_message',
  'alert.channel_code_requested',
] as const satisfies readonly BillingEmailEventType[];

export type NonRoutableEmailEventType = (typeof NON_ROUTABLE_EMAIL_EVENTS)[number];

export type RoutableEmailEventType = Exclude<BillingEmailEventType, NonRoutableEmailEventType>;

/** Group of every routable customer email (a spec keeps it complete). */
export const NOTIFICATION_ROUTING_GROUP_BY_EVENT: Readonly<Record<RoutableEmailEventType, NotificationRoutingGroup>> = {
  'invoice.issued': NotificationRoutingGroup.INVOICING,
  'invoice.voided': NotificationRoutingGroup.INVOICING,
  'invoice.partial_credit_issued': NotificationRoutingGroup.INVOICING,
  'payment.succeeded': NotificationRoutingGroup.PAYMENTS,
  'payment.failed': NotificationRoutingGroup.PAYMENTS,
  'dunning_notice.issued': NotificationRoutingGroup.PAYMENTS,
  'offer.archived': NotificationRoutingGroup.SALES,
  'offer.accepted': NotificationRoutingGroup.SALES,
  'offer.declined': NotificationRoutingGroup.SALES,
  'offer.revoked': NotificationRoutingGroup.SALES,
  'offer.expired': NotificationRoutingGroup.SALES,
  'subscription.created': NotificationRoutingGroup.SALES,
  'shipment.shipped': NotificationRoutingGroup.SALES,
  'subscription.renewal_reminder': NotificationRoutingGroup.CONTRACTS,
  'subscription.price_changed': NotificationRoutingGroup.CONTRACTS,
  'subscription.cancel_scheduled': NotificationRoutingGroup.CONTRACTS,
  'subscription.canceled': NotificationRoutingGroup.CONTRACTS,
  'subscription.resumed': NotificationRoutingGroup.CONTRACTS,
  'subscription.withdrawn': NotificationRoutingGroup.CONTRACTS,
  'subscription.config_change_requested': NotificationRoutingGroup.SERVICE,
  'subscription.config_changed': NotificationRoutingGroup.SERVICE,
  'subscription.config_change_failed': NotificationRoutingGroup.SERVICE,
  'addon.activated': NotificationRoutingGroup.SERVICE,
  'addon.deactivated': NotificationRoutingGroup.SERVICE,
  'addon.provision_failed': NotificationRoutingGroup.SERVICE,
  'customer_cloud_account.verification_failed': NotificationRoutingGroup.SERVICE,
  'customer_cloud_account.locked': NotificationRoutingGroup.SERVICE,
  'customer_cloud_account.unlocked': NotificationRoutingGroup.SERVICE,
  'subscription.service.left_in_customer_cloud': NotificationRoutingGroup.SERVICE,
  'addon.teardown_failed': NotificationRoutingGroup.SERVICE,
  'antivirus_threat.detected': NotificationRoutingGroup.SERVICE,
  'interconnect_peering.accepted': NotificationRoutingGroup.SERVICE,
  'app_installation.failed': NotificationRoutingGroup.SERVICE,
  'backup.failed': NotificationRoutingGroup.SERVICE,
  'backup.overdue': NotificationRoutingGroup.SERVICE,
  'domain.activated': NotificationRoutingGroup.SERVICE,
  'domain.failed': NotificationRoutingGroup.SERVICE,
  'domain.renewal_failed': NotificationRoutingGroup.SERVICE,
  'domain.expiring': NotificationRoutingGroup.SERVICE,
  'domain.expired': NotificationRoutingGroup.SERVICE,
  'domain.verification_required': NotificationRoutingGroup.SERVICE,
  'domain.transfer_out': NotificationRoutingGroup.SERVICE,
  'domain.ended': NotificationRoutingGroup.SERVICE,
  'dns_zone.expiring': NotificationRoutingGroup.SERVICE,
  'dns_zone.expired': NotificationRoutingGroup.SERVICE,
  'dns_zone.records_left': NotificationRoutingGroup.SERVICE,
  'customer_dns_account.verification_failed': NotificationRoutingGroup.SERVICE,
  'customer_dns_account.locked': NotificationRoutingGroup.SERVICE,
  'customer_dns_account.unlocked': NotificationRoutingGroup.SERVICE,
  'interconnect_peering.revoked': NotificationRoutingGroup.SERVICE,
  'document.signature_requested': NotificationRoutingGroup.DOCUMENTS,
  'document.signature_reminder': NotificationRoutingGroup.DOCUMENTS,
  'document.completed': NotificationRoutingGroup.DOCUMENTS,
  'document.declined': NotificationRoutingGroup.DOCUMENTS,
  'document.voided': NotificationRoutingGroup.DOCUMENTS,
  'document.expired': NotificationRoutingGroup.DOCUMENTS,
};

/**
 * Invoice based emails: a customer reference route on the invoice's references wins over the profile route. Every
 * one of them is sent for a document that carries the reference snapshot (the invoice, or the invoice of a notice).
 */
export const REFERENCE_ROUTED_EMAIL_EVENTS: ReadonlySet<RoutableEmailEventType> = new Set<RoutableEmailEventType>([
  'invoice.issued',
  'invoice.voided',
  'invoice.partial_credit_issued',
  'payment.succeeded',
  'payment.failed',
  'dunning_notice.issued',
]);

/**
 * Changing the route of any group sends a security notice to the profile email (and the account email): redirected
 * invoices, payment, contract and service emails are a fraud vector (e.g. hiding cancellations).
 */
export const NOTIFICATION_ROUTING_SENSITIVE_GROUPS: ReadonlySet<NotificationRoutingGroup> = new Set(
  Object.values(NotificationRoutingGroup),
);

function cleanAddress(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A stored or submitted route in canonical form: trimmed, carbon copies without blanks, without the recipient and
 * without duplicates (case-insensitive). `null` when there is no recipient.
 */
export function normalizeNotificationRoute(value: unknown): NotificationRoute | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const raw = value as { email?: unknown; cc?: unknown };
  const email = cleanAddress(raw.email);

  if (!email) {
    return null;
  }

  const seen = new Set<string>([email.toLowerCase()]);
  const cc: string[] = [];

  for (const entry of Array.isArray(raw.cc) ? raw.cc : []) {
    const address = cleanAddress(entry);
    const key = address.toLowerCase();

    if (!address || seen.has(key)) {
      continue;
    }

    seen.add(key);
    cc.push(address);
  }

  return { email, cc };
}

/** Routes by group in canonical form; unknown groups and routes without a recipient are dropped. */
export function normalizeNotificationRouting(value: unknown): NotificationRouting {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const result: NotificationRouting = {};

  for (const group of NOTIFICATION_ROUTING_GROUPS) {
    const route = normalizeNotificationRoute((value as Record<string, unknown>)[group]);

    if (route) {
      result[group] = route;
    }
  }

  return result;
}

function sameRoute(a: NotificationRoute | null | undefined, b: NotificationRoute | null | undefined): boolean {
  if (!a || !b) {
    return !a && !b;
  }

  const key = (route: NotificationRoute) =>
    [route.email, ...[...route.cc].sort((x, y) => x.localeCompare(y))].map((entry) => entry.toLowerCase()).join(',');

  return key(a) === key(b);
}

/** Groups whose route differs between two routings. */
export function changedNotificationRoutingGroups(
  previous: NotificationRouting | null | undefined,
  next: NotificationRouting | null | undefined,
): NotificationRoutingGroup[] {
  return NOTIFICATION_ROUTING_GROUPS.filter((group) => !sameRoute(previous?.[group], next?.[group]));
}
