import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationLink,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_DOMAINS_PAGE, DNS_ZONES_PAGE } from '../constants/dns-manager.constants';

/** Live notifications of the DNS add-on: state of own domains and records left behind when a service ended. */
export function dnsManagerNotices(context: DecabillNotificationContext): ContributorNotices {
  const list = (): string[] => (context.isStaff() ? DNS_ZONES_PAGE : DNS_DOMAINS_PAGE);
  const domain = (event: ServerNotificationEvent): NotificationLink => {
    const id = notificationParam(event, 'zoneId');

    return { commands: id ? [...list(), id] : list() };
  };
  const name = (event: ServerNotificationEvent): string => notificationParam(event, 'name');

  return {
    events: {
      'dns_zone.activated': {
        title: $localize`:@@dns-manager-noticeZoneActivatedTitle:Domain active`,
        message: (event) =>
          $localize`:@@dns-manager-noticeZoneActivatedMessage:The domain ${name(event)}:domain: is delegated and its records are live.`,
        link: domain,
      },
      'dns_zone.expiring': {
        title: $localize`:@@dns-manager-noticeZoneExpiringTitle:Unused domain will be removed`,
        message: (event) =>
          $localize`:@@dns-manager-noticeZoneExpiringMessage:The domain ${name(event)}:domain: was never delegated and is removed soon. Delegate it or assign it to a service to keep it.`,
        link: domain,
      },
      'dns_zone.expired': {
        title: $localize`:@@dns-manager-noticeZoneExpiredTitle:Unused domain removed`,
        message: (event) =>
          $localize`:@@dns-manager-noticeZoneExpiredMessage:The domain ${name(event)}:domain: was never delegated and has been removed.`,
        link: () => ({ commands: list() }),
      },
      'dns_zone.records_left': {
        title: $localize`:@@dns-manager-noticeRecordsLeftTitle:DNS records left`,
        message: (event) =>
          $localize`:@@dns-manager-noticeRecordsLeftMessage:Records of an ended service could not be deleted in the domain ${name(event)}:domain:. Delete them with your DNS provider.`,
        link: domain,
      },
    },
  };
}
