import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';

export const cloudAccountsPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'customer_cloud_account.locked': {
    title: $localize`:@@decabillNotifications-customerCloudAccountLockedTitle:Cloud account locked`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerCloudAccountLockedMessage:The cloud account "${notificationParam(event, 'name')}:name:" was locked. It cannot be used for new orders; running services keep working.`,
    link: links.cloudAccount,
  },
  'customer_cloud_account.unlocked': {
    title: $localize`:@@decabillNotifications-customerCloudAccountUnlockedTitle:Cloud account unlocked`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerCloudAccountUnlockedMessage:The cloud account "${notificationParam(event, 'name')}:name:" was unlocked. It can be used for new orders again.`,
    link: links.cloudAccount,
  },
  'customer_cloud_account.verification_failed': {
    title: $localize`:@@decabillNotifications-customerCloudAccountInvalidTitle:Cloud account credentials rejected`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerCloudAccountInvalidMessage:The provider rejected the credentials of the cloud account "${notificationParam(event, 'name')}:name:". Update them to manage its services again.`,
    link: links.cloudAccount,
  },
  'customer_cloud_account.verified': {
    title: $localize`:@@decabillNotifications-customerCloudAccountVerifiedTitle:Cloud account verified`,
    message: (event) =>
      $localize`:@@decabillNotifications-customerCloudAccountVerifiedMessage:The credentials of the cloud account "${notificationParam(event, 'name')}:name:" work again.`,
    link: links.cloudAccount,
  },
});
