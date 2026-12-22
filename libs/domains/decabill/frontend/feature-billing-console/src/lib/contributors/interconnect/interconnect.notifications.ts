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

/** Service tab of the add-on (`InterconnectContributorModule` service tab id). */
const INTERCONNECT_SERVICE_TAB = 'interconnect';
/** Contributor page of the networks area (customer `/addons/networks`, staff `/administration/extensions/networks`). */
const INTERCONNECT_NETWORKS_PAGE = 'networks';

/** Networks area of the viewer, or the network's detail page when the event names one. */
function networkLink(context: DecabillNotificationContext, event: ServerNotificationEvent): NotificationLink {
  const base = contributorPageLink(context.isStaff() ? 'admin' : 'customer', INTERCONNECT_NETWORKS_PAGE);
  const networkId = notificationParam(event, 'networkId');

  return { commands: networkId ? [...base, networkId] : base };
}

/**
 * Live notifications of the Interconnect add-on: peerings. Member joins / failures and link health arrive as add-on
 * notices of the service (`interconnectNoticePresenters`), the matching events are webhooks only.
 */
export function interconnectNotificationPresenters(
  context: DecabillNotificationContext,
): DecabillNotificationPresenters {
  const network = (event: ServerNotificationEvent) => networkLink(context, event);

  return {
    'interconnect_peering.requested': {
      title: $localize`:@@decabillNotifications-interconnectPeeringRequestedTitle:Peering invitation created`,
      message: $localize`:@@decabillNotifications-interconnectPeeringRequestedMessage:A peering invitation was created for one of your networks.`,
      link: network,
    },
    'interconnect_peering.accepted': {
      title: $localize`:@@decabillNotifications-interconnectPeeringAcceptedTitle:Peering accepted`,
      message: $localize`:@@decabillNotifications-interconnectPeeringAcceptedMessage:A network peering was accepted and is being connected.`,
      link: network,
    },
    'interconnect_peering.revoked': {
      title: $localize`:@@decabillNotifications-interconnectPeeringRevokedTitle:Peering revoked`,
      message: $localize`:@@decabillNotifications-interconnectPeeringRevokedMessage:A network peering was revoked and disconnected.`,
      link: network,
    },
  };
}

/** Module notices of the Interconnect add-on (`addon.notice`) and their recovery notices. */
export function interconnectNoticePresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const tab = (event: ServerNotificationEvent) => context.serviceLink(event, INTERCONNECT_SERVICE_TAB);

  return {
    'interconnect.join_failed': {
      title: $localize`:@@decabillNotifications-interconnectJoinFailedTitle:Network join failed`,
      message: $localize`:@@decabillNotifications-interconnectJoinFailedMessage:The server could not join its Interconnect network. Retry in the Interconnect tab of the service.`,
      link: tab,
    },
    'interconnect.link_down': {
      title: $localize`:@@decabillNotifications-interconnectNoticeLinkDownTitle:Interconnect link down`,
      message: (event) => {
        const name = notificationParam(event, 'interfaceName');

        return name
          ? $localize`:@@decabillNotifications-interconnectNoticeLinkDownMessage:The Interconnect link ${name}:interface: of this server is down.`
          : $localize`:@@decabillNotifications-interconnectNoticeLinkDownPlainMessage:An Interconnect link of this server is down.`;
      },
      link: tab,
    },
    'interconnect.wireguard_unavailable': {
      title: $localize`:@@decabillNotifications-interconnectWireguardUnavailableTitle:WireGuard unavailable`,
      message: $localize`:@@decabillNotifications-interconnectWireguardUnavailableMessage:WireGuard is not available on this server. WireGuard links stay down; use GRE or VXLAN instead.`,
      link: tab,
    },
    // Recovery notices (the condition of an earlier notice is over).
    'interconnect.join_failed.resolved': {
      title: $localize`:@@decabillNotifications-interconnectJoinResolvedTitle:Joined the network`,
      message: $localize`:@@decabillNotifications-interconnectJoinResolvedMessage:The server joined its Interconnect network.`,
      link: tab,
    },
    'interconnect.link_down.resolved': {
      title: $localize`:@@decabillNotifications-interconnectLinkDownResolvedTitle:Interconnect links up`,
      message: $localize`:@@decabillNotifications-interconnectLinkDownResolvedMessage:All Interconnect links of this server are up again.`,
      link: tab,
    },
    'interconnect.wireguard_unavailable.resolved': {
      title: $localize`:@@decabillNotifications-interconnectWireguardResolvedTitle:WireGuard available`,
      message: $localize`:@@decabillNotifications-interconnectWireguardResolvedMessage:WireGuard is available on this server again.`,
      link: tab,
    },
  };
}

export function interconnectNotificationSources(): Record<string, string> {
  return { interconnect: $localize`:@@decabillNotifications-sourceInterconnect:Interconnect` };
}
