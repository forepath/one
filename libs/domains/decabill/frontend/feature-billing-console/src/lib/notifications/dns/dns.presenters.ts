import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';

export const dnsPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'customer_dns_account.locked': {
    title: $localize`:@@decabillNotifications-customerDnsAccountLockedTitle:DNS account locked`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerDnsAccountLockedMessage:The DNS account "${notificationParam(event, 'name')}:name:" was locked. No further domains can be added; connected domains keep working.`,
    link: links.dnsAccount,
  },
  'customer_dns_account.unlocked': {
    title: $localize`:@@decabillNotifications-customerDnsAccountUnlockedTitle:DNS account unlocked`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerDnsAccountUnlockedMessage:The DNS account "${notificationParam(event, 'name')}:name:" was unlocked. Domains can be added again.`,
    link: links.dnsAccount,
  },
  'customer_dns_account.verification_failed': {
    title: $localize`:@@decabillNotifications-customerDnsAccountInvalidTitle:DNS account credentials rejected`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerDnsAccountInvalidMessage:The provider rejected the credentials of the DNS account "${notificationParam(event, 'name')}:name:". Update them to manage its domains again.`,
    link: links.dnsAccount,
  },
  'customer_dns_account.verified': {
    title: $localize`:@@decabillNotifications-customerDnsAccountVerifiedTitle:DNS account verified`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerDnsAccountVerifiedMessage:The credentials of the DNS account "${notificationParam(event, 'name')}:name:" work again.`,
    link: links.dnsAccount,
  },
});
