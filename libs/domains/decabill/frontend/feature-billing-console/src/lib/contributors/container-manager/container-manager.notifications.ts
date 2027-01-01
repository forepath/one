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

import { CONTAINER_SWARMS_PAGE_ID } from './container-manager.constants';

/** Module notices of the Containers add-on (`addon.notice`): swarms, and the recovery of their problems. */
export function containerManagerNoticePresenters(context: DecabillNotificationContext): DecabillNotificationPresenters {
  const link = (event: ServerNotificationEvent): NotificationLink => {
    const base = contributorPageLink(context.isStaff() ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID);
    const swarmId = notificationParam(event, 'swarmId');

    return { commands: swarmId ? [...base, swarmId] : base };
  };

  return {
    'container_manager.swarm_started': {
      title: $localize`:@@decabillNotifications-swarmStartedTitle:Swarm started`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmStartedMessage:The swarm ${notificationParam(event, 'swarm')}:swarm: is running. Prepared stacks are being deployed.`,
      link,
    },
    'container_manager.swarm_node_problem': {
      title: $localize`:@@decabillNotifications-swarmNodeTitle:Problem with a server of a swarm`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmNodeMessage:${notificationParam(event, 'node')}:server: in the swarm ${notificationParam(event, 'swarm')}:swarm: needs attention. Its page shows the reason.`,
      link,
    },
    'container_manager.swarm_stack_failed': {
      title: $localize`:@@decabillNotifications-swarmStackTitle:Problem with a stack`,
      message: (event) =>
        notificationParam(event, 'waiting')
          ? $localize`:@@decabillNotifications-swarmStackWaitingMessage:The stack ${notificationParam(event, 'stack')}:stack: in the swarm ${notificationParam(event, 'swarm')}:swarm: waits for containers that do not stop. Its page shows more about it.`
          : $localize`:@@decabillNotifications-swarmStackMessage:The stack ${notificationParam(event, 'stack')}:stack: could not be deployed to the swarm ${notificationParam(event, 'swarm')}:swarm:.`,
      link,
    },
    'container_manager.swarm_unreachable': {
      title: $localize`:@@decabillNotifications-swarmUnreachableTitle:Swarm unreachable`,
      message: (event) =>
        notificationParam(event, 'cause') === 'majority_lost'
          ? $localize`:@@decabillNotifications-swarmMajorityLostMessage:The managers of the swarm ${notificationParam(event, 'swarm')}:swarm: have lost their majority. Containers keep running, but nothing can be changed.`
          : $localize`:@@decabillNotifications-swarmUnreachableMessage:No manager of the swarm ${notificationParam(event, 'swarm')}:swarm: answers.`,
      link,
    },
    'container_manager.swarm_recovered': {
      title: $localize`:@@decabillNotifications-swarmRecoveredTitle:Swarm recovered`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmRecoveredMessage:The swarm ${notificationParam(event, 'swarm')}:swarm: runs again with the manager ${notificationParam(event, 'node')}:node:. The other managers join again as soon as they answer.`,
      link,
    },
    'container_manager.swarm_majority_at_risk': {
      title: $localize`:@@decabillNotifications-swarmMajorityTitle:Swarm close to losing its majority`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmMajorityMessage:If one more manager of the swarm ${notificationParam(event, 'swarm')}:swarm: fails, it cannot be managed any more.`,
      link,
    },
    'container_manager.swarm_volume_waiting': {
      title: $localize`:@@decabillNotifications-swarmVolumeWaitingTitle:Service waits for its server`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmVolumeWaitingMessage:${notificationParam(event, 'services')}:services: waits for the server ${notificationParam(event, 'server')}:server:: its data is there.`,
      link,
    },
    'container_manager.swarm_volume_missing': {
      title: $localize`:@@decabillNotifications-swarmVolumeMissingTitle:Data of a service is missing`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmVolumeMissingMessage:${notificationParam(event, 'services')}:services: stays stopped: its data on the server ${notificationParam(event, 'server')}:server: is missing. The swarm shows what can be done.`,
      link,
    },
    'container_manager.swarm_volume_outdated': {
      title: $localize`:@@decabillNotifications-swarmVolumeOutdatedTitle:Data of a service is outdated`,
      message: (event) =>
        $localize`:@@decabillNotifications-swarmVolumeOutdatedMessage:${notificationParam(event, 'services')}:services: stays stopped: its data on the server ${notificationParam(event, 'server')}:server: is older than before.`,
      link,
    },
    'container_manager.swarm_volume_waiting.resolved': {
      title: $localize`:@@decabillNotifications-swarmVolumeWaitingResolvedTitle:Server with the data is back`,
      message: $localize`:@@decabillNotifications-swarmVolumeWaitingResolvedMessage:The services that waited for it can start again.`,
      link,
    },
    'container_manager.swarm_volume_missing.resolved': {
      title: $localize`:@@decabillNotifications-swarmVolumeMissingResolvedTitle:Missing data is no longer reported`,
      message: $localize`:@@decabillNotifications-swarmVolumeMissingResolvedMessage:The data is there again, or an empty start was confirmed.`,
      link,
    },
    'container_manager.swarm_volume_outdated.resolved': {
      title: $localize`:@@decabillNotifications-swarmVolumeOutdatedResolvedTitle:Outdated data is no longer reported`,
      message: $localize`:@@decabillNotifications-swarmVolumeOutdatedResolvedMessage:Newer data is there again, or the older data was confirmed.`,
      link,
    },
    'container_manager.swarm_node_problem.resolved': {
      title: $localize`:@@decabillNotifications-swarmNodeResolvedTitle:Server is back in its swarm`,
      message: $localize`:@@decabillNotifications-swarmNodeResolvedMessage:The problem with a server of a swarm is over.`,
      link,
    },
    'container_manager.swarm_stack_failed.resolved': {
      title: $localize`:@@decabillNotifications-swarmStackResolvedTitle:Problem with a stack is over`,
      message: $localize`:@@decabillNotifications-swarmStackResolvedMessage:The stack is deployed, or its old containers have stopped.`,
      link,
    },
    'container_manager.swarm_unreachable.resolved': {
      title: $localize`:@@decabillNotifications-swarmUnreachableResolvedTitle:Swarm reachable again`,
      message: $localize`:@@decabillNotifications-swarmUnreachableResolvedMessage:A manager of the swarm answers again.`,
      link,
    },
    'container_manager.swarm_majority_at_risk.resolved': {
      title: $localize`:@@decabillNotifications-swarmMajorityResolvedTitle:Swarm has enough managers again`,
      message: $localize`:@@decabillNotifications-swarmMajorityResolvedMessage:The swarm tolerates the failure of a manager again.`,
      link,
    },
  };
}
