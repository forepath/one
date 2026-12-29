import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';
import { contributorPageLink } from '../contributor-ui.registry';

import { DNS_DOMAINS_PAGE_ID } from './dns-manager.constants';

/** Live notifications of the DNS add-on: state of own domains and records left behind when a service ended. */
export function dnsManagerNotificationPresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const list = (): string[] =>
    context.isStaff() ? ['/administration', 'dns-zones'] : contributorPageLink('customer', DNS_DOMAINS_PAGE_ID);
  const domain = (event: ServerNotificationEvent): NotificationLink => {
    const id = notificationParam(event, 'zoneId');

    return { commands: id ? [...list(), id] : list() };
  };
  const name = (event: ServerNotificationEvent): string => notificationParam(event, 'name') ?? '';

  return {
    'dns_zone.activated': {
      title: $localize`:@@decabillNotifications-dnsZoneActivatedTitle:Domain active`,
      message: (event) =>
        $localize`:@@decabillNotifications-dnsZoneActivatedMessage:The domain ${name(event)}:domain: is delegated and its records are live.`,
      link: domain,
    },
    'dns_zone.expiring': {
      title: $localize`:@@decabillNotifications-dnsZoneExpiringTitle:Unused domain will be removed`,
      message: (event) =>
        $localize`:@@decabillNotifications-dnsZoneExpiringMessage:The domain ${name(event)}:domain: was never delegated and is removed soon. Delegate it or assign it to a service to keep it.`,
      link: domain,
    },
    'dns_zone.expired': {
      title: $localize`:@@decabillNotifications-dnsZoneExpiredTitle:Unused domain removed`,
      message: (event) =>
        $localize`:@@decabillNotifications-dnsZoneExpiredMessage:The domain ${name(event)}:domain: was never delegated and has been removed.`,
      link: () => ({ commands: list() }),
    },
    'dns_zone.records_left': {
      title: $localize`:@@decabillNotifications-dnsRecordsLeftTitle:DNS records left`,
      message: (event) =>
        $localize`:@@decabillNotifications-dnsRecordsLeftMessage:Records of an ended service could not be deleted in the domain ${name(event)}:domain:. Delete them with your DNS provider.`,
      link: domain,
    },
  };
}
