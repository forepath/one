import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationContext } from './decabill-notification.types';
import type { NotificationLinks } from './notification-links.types';
import { toLink } from './notification-texts.utils';

/** Ids of the service of a notice, `null` without one. */
function findService(event: ServerNotificationEvent): readonly [string, string] | null {
  const subscriptionId = notificationParam(event, 'subscriptionId');
  const itemId = notificationParam(event, 'itemId');

  return subscriptionId && itemId ? [subscriptionId, itemId] : null;
}

/** Links of the viewer's console (customer pages or administration pages). */
export function createDecabillNotificationContext(isStaff: () => boolean): DecabillNotificationContext {
  return {
    isStaff,
    serviceLink(event, tab = 'details') {
      const service = findService(event);

      if (!service) return null;

      const [subscriptionId, itemId] = service;

      return toLink([
        isStaff() ? '/administration/subscriptions' : '/subscriptions',
        subscriptionId,
        'services',
        itemId,
        tab,
      ]);
    },
  };
}

export function createNotificationLinks({ isStaff, serviceLink }: DecabillNotificationContext): NotificationLinks {
  /** The list in the administration, searched for the entry, or the list of the customer. */
  const toList = (
    event: ServerNotificationEvent,
    { staff, customer, search, param }: Readonly<Record<'staff' | 'customer' | 'search' | 'param', string>>,
  ): NotificationLink =>
    isStaff() ? toLink([staff], { [search]: notificationParam(event, param) || undefined }) : toLink([customer]);
  const toDocument = (event: ServerNotificationEvent, staffPage: readonly string[]): NotificationLink => {
    const id = notificationParam(event, 'documentId');
    const list = isStaff() ? '/administration/documents' : '/documents';

    return toLink(id ? [list, id, ...(isStaff() ? staffPage : [])] : [list]);
  };
  /** Staff open the accounts of a customer from the profile. */
  const toAccount = (event: ServerNotificationEvent, idParam: string, page: readonly string[]): NotificationLink => {
    const id = notificationParam(event, idParam);

    return isStaff() ? toLink(['/administration/customer-profiles']) : toLink([...page, ...(id ? [id] : [])]);
  };

  return {
    service: (event) => serviceLink(event),
    adminService: (event) => {
      const service = findService(event);

      return service && toLink(['/administration/subscriptions', service[0], 'services', service[1], 'details']);
    },
    subscriptions: (event) =>
      serviceLink(event) ?? toLink([isStaff() ? '/administration/subscriptions' : '/subscriptions']),
    endedSubscription: (event) =>
      toList(event, {
        staff: '/administration/subscriptions',
        customer: '/subscriptions',
        search: 'sub-q',
        param: 'subscriptionNumber',
      }),
    invoice: (event) =>
      toList(event, {
        staff: '/administration/billing',
        customer: '/invoices',
        search: 'inv-q',
        param: 'invoiceNumber',
      }),
    offer: (event) =>
      toList(event, { staff: '/administration/offers', customer: '/offers', search: 'off-q', param: 'offerNumber' }),
    document: (event) => toDocument(event, []),
    signature: (event) => toDocument(event, ['sign']),
    cloudAccount: (event) => toAccount(event, 'customerCloudAccountId', ['/cloud-accounts']),
    dnsAccount: (event) => toAccount(event, 'customerDnsAccountId', ['/cloud-accounts', 'dns']),
  };
}
