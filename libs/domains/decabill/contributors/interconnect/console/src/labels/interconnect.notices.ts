import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  notificationParam,
  type NotificationPresenter,
} from '@forepath/shared/frontend/util-contributor-ui';

import { INTERCONNECT_TAB_ID } from '../constants/interconnect.constants';
import { networksPageLink } from '../utils/interconnect-links.utils';

/** Words of peerings and of problems on a server. Members and links report through the notices of their service. */
export function interconnectNotices(context: DecabillNotificationContext): ContributorNotices {
  const tab: NotificationPresenter['link'] = (event) => context.serviceLink(event, INTERCONNECT_TAB_ID);
  /** The network of the event, or the list when it names none. */
  const network: NotificationPresenter['link'] = (event) => {
    const list = networksPageLink(context.isStaff());
    const networkId = notificationParam(event, 'networkId');

    return { commands: networkId ? [...list, networkId] : list };
  };

  return {
    events: {
      'interconnect_peering.requested': {
        title: $localize`:@@interconnect-notice-PeeringRequestedTitle:Peering invitation created`,
        message: $localize`:@@interconnect-notice-PeeringRequestedMessage:A peering invitation was created for one of your networks.`,
        link: network,
      },
      'interconnect_peering.accepted': {
        title: $localize`:@@interconnect-notice-PeeringAcceptedTitle:Peering accepted`,
        message: $localize`:@@interconnect-notice-PeeringAcceptedMessage:A network peering was accepted and is being connected.`,
        link: network,
      },
      'interconnect_peering.revoked': {
        title: $localize`:@@interconnect-notice-PeeringRevokedTitle:Peering revoked`,
        message: $localize`:@@interconnect-notice-PeeringRevokedMessage:A network peering was revoked and disconnected.`,
        link: network,
      },
    },
    codes: {
      'interconnect.join_failed': {
        title: $localize`:@@interconnect-notice-JoinFailedTitle:Network join failed`,
        message: $localize`:@@interconnect-notice-JoinFailedMessage:The server could not join its Interconnect network. Retry in the Interconnect tab of the service.`,
        link: tab,
      },
      'interconnect.link_down': {
        title: $localize`:@@interconnect-notice-NoticeLinkDownTitle:Interconnect link down`,
        message: (event) => {
          const name = notificationParam(event, 'interfaceName');

          return name
            ? $localize`:@@interconnect-notice-NoticeLinkDownMessage:The Interconnect link ${name}:interface: of this server is down.`
            : $localize`:@@interconnect-notice-NoticeLinkDownPlainMessage:An Interconnect link of this server is down.`;
        },
        link: tab,
      },
      'interconnect.wireguard_unavailable': {
        title: $localize`:@@interconnect-notice-WireguardUnavailableTitle:WireGuard unavailable`,
        message: $localize`:@@interconnect-notice-WireguardUnavailableMessage:WireGuard is not available on this server. WireGuard links stay down; use GRE or VXLAN instead.`,
        link: tab,
      },
      // Recovery notices (the condition of an earlier notice is over).
      'interconnect.join_failed.resolved': {
        title: $localize`:@@interconnect-notice-JoinResolvedTitle:Joined the network`,
        message: $localize`:@@interconnect-notice-JoinResolvedMessage:The server joined its Interconnect network.`,
        link: tab,
      },
      'interconnect.link_down.resolved': {
        title: $localize`:@@interconnect-notice-LinkDownResolvedTitle:Interconnect links up`,
        message: $localize`:@@interconnect-notice-LinkDownResolvedMessage:All Interconnect links of this server are up again.`,
        link: tab,
      },
      'interconnect.wireguard_unavailable.resolved': {
        title: $localize`:@@interconnect-notice-WireguardResolvedTitle:WireGuard available`,
        message: $localize`:@@interconnect-notice-WireguardResolvedMessage:WireGuard is available on this server again.`,
        link: tab,
      },
    },
  };
}
