import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../../notifications/decabill-notification.types';

import { NETWORK_MANAGER_TAB_ID } from './network-manager.constants';

/** Live notifications of the Network Manager add-on (commit-confirm changes, firewall rules). */
export function networkManagerNotificationPresenters(
  context: DecabillNotificationContext,
): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, NETWORK_MANAGER_TAB_ID);

  return {
    'network_change.applied': {
      title: $localize`:@@decabillNotifications-networkChangeAppliedTitle:Network change applied`,
      message: $localize`:@@decabillNotifications-networkChangeAppliedMessage:A network change was applied and confirmed.`,
      link: tab,
    },
    'network_change.rolled_back': {
      title: $localize`:@@decabillNotifications-networkChangeRolledBackTitle:Network change rolled back`,
      message: $localize`:@@decabillNotifications-networkChangeRolledBackMessage:A network change was not confirmed in time and was rolled back.`,
      link: tab,
    },
    'firewall_rule.created': {
      title: $localize`:@@decabillNotifications-firewallRuleCreatedTitle:Firewall rule added`,
      message: (event) =>
        $localize`:@@decabillNotifications-firewallRuleCreatedMessage:A firewall rule was added (${notificationParam(event, 'backend')}:backend:).`,
      link: tab,
    },
    'firewall_rule.deleted': {
      title: $localize`:@@decabillNotifications-firewallRuleDeletedTitle:Firewall rule removed`,
      message: (event) =>
        $localize`:@@decabillNotifications-firewallRuleDeletedMessage:A firewall rule was removed (${notificationParam(event, 'backend')}:backend:).`,
      link: tab,
    },
  };
}

export function networkManagerNotificationSources(): Record<string, string> {
  return { 'network-manager': $localize`:@@decabillNotifications-sourceNetworkManager:Network Manager` };
}
