/** Subjects of customer emails. A customer can name a recipient of its own for each. */
export const NotificationRoutingGroup = {
  /** Invoices and credit notes. */
  INVOICING: 'invoicing',
  /** Payment confirmations, failed payments, dunning notices, and the address for the payment provider. */
  PAYMENTS: 'payments',
  /** Offers, order confirmations and shipments. */
  SALES: 'sales',
  /** Renewals, price changes, cancellations and withdrawals of subscriptions. */
  CONTRACTS: 'contracts',
  /** Configuration changes, add-ons and access notices of running services. */
  SERVICE: 'service',
  /** Signature requests, reminders, signed documents and notices of documents. */
  DOCUMENTS: 'documents',
} as const;

export type NotificationRoutingGroup = (typeof NotificationRoutingGroup)[keyof typeof NotificationRoutingGroup];

/** In the order in which the consoles show them. */
export const NOTIFICATION_ROUTING_GROUPS: readonly NotificationRoutingGroup[] = Object.values(NotificationRoutingGroup);

/** Most carbon copies of one route. Limits how many emails an account can cause. */
export const NOTIFICATION_ROUTE_MAX_CC = 20;

/** As long as the email column of the profile. */
export const NOTIFICATION_ROUTE_EMAIL_MAX_LENGTH = 255;

/**
 * Changing one of these routes sends a security notice to the address of the profile and of the account: somebody who
 * redirects invoices or cancellations could hide a fraud.
 */
export const NOTIFICATION_ROUTING_SENSITIVE_GROUPS: ReadonlySet<NotificationRoutingGroup> = new Set(
  NOTIFICATION_ROUTING_GROUPS,
);
