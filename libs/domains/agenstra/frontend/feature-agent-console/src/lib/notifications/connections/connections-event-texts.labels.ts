import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function connectionsEventTexts(): WebhookEventTexts {
  return {
    'connection.created': {
      label: $localize`:@@webhookEvent-connection-created-label:Connection created`,
      description: $localize`:@@webhookEvent-connection-created-description:An Atlassian site connection was added for all workspaces.`,
    },
    'connection.updated': {
      label: $localize`:@@webhookEvent-connection-updated-label:Connection updated`,
      description: $localize`:@@webhookEvent-connection-updated-description:An Atlassian site connection was changed.`,
    },
    'connection.deleted': {
      label: $localize`:@@webhookEvent-connection-deleted-label:Connection deleted`,
      description: $localize`:@@webhookEvent-connection-deleted-description:An Atlassian site connection was deleted.`,
    },
    'connection.test_failed': {
      label: $localize`:@@webhookEvent-connection-test_failed-label:Connection test failed`,
      description: $localize`:@@webhookEvent-connection-test_failed-description:Testing an Atlassian site connection failed.`,
    },
  };
}
