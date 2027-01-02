import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';

type LinkOf = (event: ServerNotificationEvent) => NotificationLink;

/** Where a notice leads: staff to the administration, customers to their own pages. */
export interface NotificationLinks {
  /** The page of the service, `null` without one. */
  readonly service: (event: ServerNotificationEvent) => NotificationLink | null;
  /** The same in the administration. */
  readonly adminService: (event: ServerNotificationEvent) => NotificationLink | null;
  /** The page of the service or the list. */
  readonly subscriptions: LinkOf;
  /** Ended services have no page: the list, searched for the subscription. */
  readonly endedSubscription: LinkOf;
  readonly invoice: LinkOf;
  readonly offer: LinkOf;
  readonly document: LinkOf;
  /** Staff sign on a page of its own. */
  readonly signature: LinkOf;
  readonly cloudAccount: LinkOf;
  readonly dnsAccount: LinkOf;
}
