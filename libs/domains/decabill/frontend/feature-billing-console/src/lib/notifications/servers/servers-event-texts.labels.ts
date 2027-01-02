import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function serversEventTexts(): WebhookEventTexts {
  return {
    'node_agent.enrolled': {
      label: $localize`:@@webhookEvent-node_agent-enrolled-label:Node agent enrolled`,
      description: $localize`:@@webhookEvent-node_agent-enrolled-description:The node agent of a service registered with its one-time token.`,
    },
    'node_agent.online': {
      label: $localize`:@@webhookEvent-node_agent-online-label:Node agent back online`,
      description: $localize`:@@webhookEvent-node_agent-online-description:A node agent that was reported offline connected again.`,
    },
    'node_agent.offline': {
      label: $localize`:@@webhookEvent-node_agent-offline-label:Node agent offline`,
      description: $localize`:@@webhookEvent-node_agent-offline-description:A node agent was not heard from within the offline threshold.`,
    },
    'node_agent.key_rotated': {
      label: $localize`:@@webhookEvent-node_agent-key_rotated-label:Node agent key rotated`,
      description: $localize`:@@webhookEvent-node_agent-key_rotated-description:A node agent replaced its identity key.`,
    },
    'node_agent.revoked': {
      label: $localize`:@@webhookEvent-node_agent-revoked-label:Node agent revoked`,
      description: $localize`:@@webhookEvent-node_agent-revoked-description:A node agent was revoked (by an administrator or when its service was removed).`,
    },
    'node_action.failed': {
      label: $localize`:@@webhookEvent-node_action-failed-label:Node operation failed`,
      description: $localize`:@@webhookEvent-node_action-failed-description:A script or update run by a node agent failed, timed out or expired.`,
    },
  };
}
