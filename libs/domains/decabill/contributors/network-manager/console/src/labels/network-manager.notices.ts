import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  notificationParam,
  type NotificationPresenter,
} from '@forepath/shared/frontend/util-contributor-ui';

import { NETWORK_MANAGER_TAB_ID } from '../constants/network-manager.constants';

/** Words of confirmed changes, firewall rules, IDS / IPS and presets. */
export function networkManagerNotices(context: DecabillNotificationContext): ContributorNotices {
  const tab: NotificationPresenter['link'] = (event) => context.serviceLink(event, NETWORK_MANAGER_TAB_ID);

  return {
    events: {
      'network_change.applied': {
        title: $localize`:@@network-manager-notice-networkChangeAppliedTitle:Network change applied`,
        message: $localize`:@@network-manager-notice-networkChangeAppliedMessage:A network change was applied and confirmed.`,
        link: tab,
      },
      'network_change.rolled_back': {
        title: $localize`:@@network-manager-notice-networkChangeRolledBackTitle:Network change rolled back`,
        message: $localize`:@@network-manager-notice-networkChangeRolledBackMessage:A network change was not confirmed in time and was rolled back.`,
        link: tab,
      },
      'firewall_rule.created': {
        title: $localize`:@@network-manager-notice-firewallRuleCreatedTitle:Firewall rule added`,
        message: (event) =>
          $localize`:@@network-manager-notice-firewallRuleCreatedMessage:A firewall rule was added (${notificationParam(event, 'backend')}:backend:).`,
        link: tab,
      },
      'firewall_rule.deleted': {
        title: $localize`:@@network-manager-notice-firewallRuleDeletedTitle:Firewall rule removed`,
        message: (event) =>
          $localize`:@@network-manager-notice-firewallRuleDeletedMessage:A firewall rule was removed (${notificationParam(event, 'backend')}:backend:).`,
        link: tab,
      },
    },
    codes: {
      'network_manager.ips_inactive': {
        title: $localize`:@@network-manager-notice-networkIpsInactiveTitle:IDS / IPS stopped`,
        message: $localize`:@@network-manager-notice-networkIpsInactiveMessage:Attacks on this server are no longer detected: Fail2Ban is not running.`,
        link: tab,
      },
      'network_manager.ips_setup_failed': {
        title: $localize`:@@network-manager-notice-networkIpsFailedTitle:IDS / IPS not set up`,
        message: $localize`:@@network-manager-notice-networkIpsFailedMessage:IDS / IPS could not be set up or removed on this server.`,
        link: tab,
      },
      'network_manager.preset_failed': {
        title: $localize`:@@network-manager-notice-networkPresetFailedTitle:Preset not applied`,
        message: (event) =>
          $localize`:@@network-manager-notice-networkPresetFailedMessage:The preset ${notificationParam(event, 'preset')}:preset: could not be applied to this server. The rollout stopped here.`,
        link: tab,
      },
      // Recovery notices (the condition of an earlier notice is over).
      'network_manager.ips_inactive.resolved': {
        title: $localize`:@@network-manager-notice-networkIpsActiveTitle:IDS / IPS running again`,
        message: $localize`:@@network-manager-notice-networkIpsActiveMessage:Attacks on this server are detected again.`,
        link: tab,
      },
      'network_manager.ips_setup_failed.resolved': {
        title: $localize`:@@network-manager-notice-networkIpsReadyTitle:IDS / IPS set up`,
        message: $localize`:@@network-manager-notice-networkIpsReadyMessage:The earlier problem with IDS / IPS on this server is solved.`,
        link: tab,
      },
      'network_manager.preset_failed.resolved': {
        title: $localize`:@@network-manager-notice-networkPresetAppliedTitle:Preset applied`,
        message: $localize`:@@network-manager-notice-networkPresetAppliedMessage:The preset could be applied to this server now.`,
        link: tab,
      },
    },
  };
}
