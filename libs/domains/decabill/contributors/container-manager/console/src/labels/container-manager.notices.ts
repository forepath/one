import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import {
  contributorPageLink,
  type DecabillNotificationContext,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  type ContributorNotices,
  type NotificationLink,
  notificationParam,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/util-contributor-ui';

/** Words of notices about swarms, and about the end of their problems. */
export function containerManagerNotices(context: DecabillNotificationContext): ContributorNotices {
  const link = (event: ServerNotificationEvent): NotificationLink => {
    const base = contributorPageLink(context.isStaff() ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID);
    const swarmId = notificationParam(event, 'swarmId');

    return { commands: swarmId ? [...base, swarmId] : base };
  };

  return {
    codes: {
      'container_manager.swarm_started': {
        title: $localize`:@@container-manager-notice-swarmStartedTitle:Swarm started`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmStartedMessage:The swarm ${notificationParam(event, 'swarm')}:swarm: is running. Prepared stacks are being deployed.`,
        link,
      },
      'container_manager.swarm_node_problem': {
        title: $localize`:@@container-manager-notice-swarmNodeTitle:Problem with a server of a swarm`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmNodeMessage:${notificationParam(event, 'node')}:server: in the swarm ${notificationParam(event, 'swarm')}:swarm: needs attention. Its page shows the reason.`,
        link,
      },
      'container_manager.swarm_stack_failed': {
        title: $localize`:@@container-manager-notice-swarmStackTitle:Problem with a stack`,
        message: (event) =>
          notificationParam(event, 'waiting')
            ? $localize`:@@container-manager-notice-swarmStackWaitingMessage:The stack ${notificationParam(event, 'stack')}:stack: in the swarm ${notificationParam(event, 'swarm')}:swarm: waits for containers that do not stop. Its page shows more about it.`
            : $localize`:@@container-manager-notice-swarmStackMessage:The stack ${notificationParam(event, 'stack')}:stack: could not be deployed to the swarm ${notificationParam(event, 'swarm')}:swarm:.`,
        link,
      },
      'container_manager.swarm_unreachable': {
        title: $localize`:@@container-manager-notice-swarmUnreachableTitle:Swarm unreachable`,
        message: (event) =>
          notificationParam(event, 'cause') === 'majority_lost'
            ? $localize`:@@container-manager-notice-swarmMajorityLostMessage:The managers of the swarm ${notificationParam(event, 'swarm')}:swarm: have lost their majority. Containers keep running, but nothing can be changed.`
            : $localize`:@@container-manager-notice-swarmUnreachableMessage:No manager of the swarm ${notificationParam(event, 'swarm')}:swarm: answers.`,
        link,
      },
      'container_manager.swarm_recovered': {
        title: $localize`:@@container-manager-notice-swarmRecoveredTitle:Swarm recovered`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmRecoveredMessage:The swarm ${notificationParam(event, 'swarm')}:swarm: runs again with the manager ${notificationParam(event, 'node')}:node:. The other managers join again as soon as they answer.`,
        link,
      },
      'container_manager.swarm_majority_at_risk': {
        title: $localize`:@@container-manager-notice-swarmMajorityTitle:Swarm close to losing its majority`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmMajorityMessage:If one more manager of the swarm ${notificationParam(event, 'swarm')}:swarm: fails, it cannot be managed any more.`,
        link,
      },
      'container_manager.swarm_volume_waiting': {
        title: $localize`:@@container-manager-notice-swarmVolumeWaitingTitle:Service waits for its server`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmVolumeWaitingMessage:${notificationParam(event, 'services')}:services: waits for the server ${notificationParam(event, 'server')}:server:: its data is there.`,
        link,
      },
      'container_manager.swarm_volume_missing': {
        title: $localize`:@@container-manager-notice-swarmVolumeMissingTitle:Data of a service is missing`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmVolumeMissingMessage:${notificationParam(event, 'services')}:services: stays stopped: its data on the server ${notificationParam(event, 'server')}:server: is missing. The swarm shows what can be done.`,
        link,
      },
      'container_manager.swarm_volume_outdated': {
        title: $localize`:@@container-manager-notice-swarmVolumeOutdatedTitle:Data of a service is outdated`,
        message: (event) =>
          $localize`:@@container-manager-notice-swarmVolumeOutdatedMessage:${notificationParam(event, 'services')}:services: stays stopped: its data on the server ${notificationParam(event, 'server')}:server: is older than before.`,
        link,
      },
      'container_manager.swarm_volume_waiting.resolved': {
        title: $localize`:@@container-manager-notice-swarmVolumeWaitingResolvedTitle:Server with the data is back`,
        message: $localize`:@@container-manager-notice-swarmVolumeWaitingResolvedMessage:The services that waited for it can start again.`,
        link,
      },
      'container_manager.swarm_volume_missing.resolved': {
        title: $localize`:@@container-manager-notice-swarmVolumeMissingResolvedTitle:Missing data is no longer reported`,
        message: $localize`:@@container-manager-notice-swarmVolumeMissingResolvedMessage:The data is there again, or an empty start was confirmed.`,
        link,
      },
      'container_manager.swarm_volume_outdated.resolved': {
        title: $localize`:@@container-manager-notice-swarmVolumeOutdatedResolvedTitle:Outdated data is no longer reported`,
        message: $localize`:@@container-manager-notice-swarmVolumeOutdatedResolvedMessage:Newer data is there again, or the older data was confirmed.`,
        link,
      },
      'container_manager.swarm_node_problem.resolved': {
        title: $localize`:@@container-manager-notice-swarmNodeResolvedTitle:Server is back in its swarm`,
        message: $localize`:@@container-manager-notice-swarmNodeResolvedMessage:The problem with a server of a swarm is over.`,
        link,
      },
      'container_manager.swarm_stack_failed.resolved': {
        title: $localize`:@@container-manager-notice-swarmStackResolvedTitle:Problem with a stack is over`,
        message: $localize`:@@container-manager-notice-swarmStackResolvedMessage:The stack is deployed, or its old containers have stopped.`,
        link,
      },
      'container_manager.swarm_unreachable.resolved': {
        title: $localize`:@@container-manager-notice-swarmUnreachableResolvedTitle:Swarm reachable again`,
        message: $localize`:@@container-manager-notice-swarmUnreachableResolvedMessage:A manager of the swarm answers again.`,
        link,
      },
      'container_manager.swarm_majority_at_risk.resolved': {
        title: $localize`:@@container-manager-notice-swarmMajorityResolvedTitle:Swarm has enough managers again`,
        message: $localize`:@@container-manager-notice-swarmMajorityResolvedMessage:The swarm tolerates the failure of a manager again.`,
        link,
      },
    },
  };
}
