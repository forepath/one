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

/** Module notices of the add-on (`addon.notice`): IDS / IPS and presets, with their recovery notices. */
export function networkManagerNoticePresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: Parameters<DecabillNotificationContext['serviceLink']>[0]) =>
    context.serviceLink(event, NETWORK_MANAGER_TAB_ID);

  return {
    'network_manager.ips_inactive': {
      title: $localize`:@@decabillNotifications-networkIpsInactiveTitle:IDS / IPS stopped`,
      message: $localize`:@@decabillNotifications-networkIpsInactiveMessage:Attacks on this server are no longer detected: Fail2Ban is not running.`,
      link: tab,
    },
    'network_manager.ips_setup_failed': {
      title: $localize`:@@decabillNotifications-networkIpsFailedTitle:IDS / IPS not set up`,
      message: $localize`:@@decabillNotifications-networkIpsFailedMessage:IDS / IPS could not be set up or removed on this server.`,
      link: tab,
    },
    'network_manager.preset_failed': {
      title: $localize`:@@decabillNotifications-networkPresetFailedTitle:Preset not applied`,
      message: (event) =>
        $localize`:@@decabillNotifications-networkPresetFailedMessage:The preset ${notificationParam(event, 'preset')}:preset: could not be applied to this server. The rollout stopped here.`,
      link: tab,
    },
    // Recovery notices (the condition of an earlier notice is over).
    'network_manager.ips_inactive.resolved': {
      title: $localize`:@@decabillNotifications-networkIpsActiveTitle:IDS / IPS running again`,
      message: $localize`:@@decabillNotifications-networkIpsActiveMessage:Attacks on this server are detected again.`,
      link: tab,
    },
    'network_manager.ips_setup_failed.resolved': {
      title: $localize`:@@decabillNotifications-networkIpsReadyTitle:IDS / IPS set up`,
      message: $localize`:@@decabillNotifications-networkIpsReadyMessage:The earlier problem with IDS / IPS on this server is solved.`,
      link: tab,
    },
    'network_manager.preset_failed.resolved': {
      title: $localize`:@@decabillNotifications-networkPresetAppliedTitle:Preset applied`,
      message: $localize`:@@decabillNotifications-networkPresetAppliedMessage:The preset could be applied to this server now.`,
      link: tab,
    },
  };
}

export function networkManagerNotificationSources(): Record<string, string> {
  return { 'network-manager': $localize`:@@decabillNotifications-sourceNetworkManager:Network` };
}
