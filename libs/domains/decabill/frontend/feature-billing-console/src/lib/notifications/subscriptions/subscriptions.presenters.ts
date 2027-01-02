import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';
import { addonNameOf, numberOf } from '../notification-texts.utils';

export const subscriptionsPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'addon.activated': {
    title: $localize`:@@decabillNotifications-addonActivatedTitle:Add-on activated`,
    message: (event) =>
      $localize`:@@decabillNotifications-addonActivatedMessage:${addonNameOf(event)}:addon: is now active on ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
    link: links.subscriptions,
  },
  'addon.deactivated': {
    title: $localize`:@@decabillNotifications-addonDeactivatedTitle:Add-on removed`,
    message: (event) =>
      $localize`:@@decabillNotifications-addonDeactivatedMessage:${addonNameOf(event)}:addon: was removed from ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
    link: links.subscriptions,
  },
  'addon.provision_failed': {
    title: $localize`:@@decabillNotifications-addonProvisionFailedTitle:Add-on setup failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-addonProvisionFailedMessage:${addonNameOf(event)}:addon: could not be set up on ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
    link: links.subscriptions,
  },
  'addon.teardown_failed': {
    title: $localize`:@@decabillNotifications-addonTeardownFailedTitle:Add-on removal failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-addonTeardownFailedMessage:${addonNameOf(event)}:addon: could not be removed from ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
    link: links.subscriptions,
  },
  'subscription.provisioned': {
    title: $localize`:@@decabillNotifications-subscriptionProvisionedTitle:Service ready`,
    message: (event) =>
      notificationParam(event, 'hostname')
        ? $localize`:@@decabillNotifications-subscriptionProvisionedHostMessage:${notificationParam(event, 'hostname')}:hostname: is set up and ready to use.`
        : $localize`:@@decabillNotifications-subscriptionProvisionedMessage:The service of ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription: is set up and ready to use.`,
    link: links.subscriptions,
  },
  'subscription.provision_failed': {
    title: $localize`:@@decabillNotifications-subscriptionProvisionFailedTitle:Service setup failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-subscriptionProvisionFailedMessage:The service of ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription: could not be set up.`,
    link: links.subscriptions,
  },
  'subscription.config_changed': {
    title: $localize`:@@decabillNotifications-configChangedTitle:Configuration changed`,
    message: (event) =>
      $localize`:@@decabillNotifications-configChangedMessage:The configuration change of ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription: was applied.`,
    link: links.subscriptions,
  },
  'subscription.config_change_failed': {
    title: $localize`:@@decabillNotifications-configChangeFailedTitle:Configuration change failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-configChangeFailedMessage:The configuration change of ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:subscription: could not be applied.`,
    link: links.subscriptions,
  },
  'subscription.service.suspended': {
    title: $localize`:@@decabillNotifications-serviceSuspendedTitle:Service suspended`,
    message: $localize`:@@decabillNotifications-serviceSuspendedMessage:A service was suspended. Customer actions are blocked until it is reactivated.`,
    link: links.service,
  },
  'subscription.service.unsuspended': {
    title: $localize`:@@decabillNotifications-serviceUnsuspendedTitle:Service reactivated`,
    message: $localize`:@@decabillNotifications-serviceUnsuspendedMessage:A suspended service is available again.`,
    link: links.service,
  },
  'subscription.service.deletion_failed': {
    title: $localize`:@@decabillNotifications-serverDeletionFailedTitle:Server not deleted`,
    message: (event) =>
      $localize`:@@decabillNotifications-serverDeletionFailedMessage:The server ${notificationParam(event, 'providerReference')}:server: of the ended subscription ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:number: could not be deleted at the provider and may still cause costs. The deletion is retried automatically.`,
    link: links.endedSubscription,
  },
  'subscription.service.deletion_resolved': {
    title: $localize`:@@decabillNotifications-serverDeletionResolvedTitle:Server deleted`,
    message: (event) =>
      $localize`:@@decabillNotifications-serverDeletionResolvedMessage:The server ${notificationParam(event, 'providerReference')}:server: of the ended subscription ${numberOf(event, 'subscriptionNumber', 'subscriptionId')}:number: is gone.`,
    link: links.endedSubscription,
  },
  'subscription.service.left_in_customer_cloud': {
    title: $localize`:@@decabillNotifications-serviceLeftInCustomerCloudTitle:Server left in your cloud account`,
    message: $localize`:@@decabillNotifications-serviceLeftInCustomerCloudMessage:A service ended, but its server could not be deleted in the cloud account. Delete it with the provider.`,
    link: links.endedSubscription,
  },
});
