import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function identityEventTexts(): WebhookEventTexts {
  return {
    'client_user.created': {
      label: $localize`:@@webhookEvent-client_user-created-label:Workspace member added`,
      description: $localize`:@@webhookEvent-client_user-created-description:A user was added as a member of a workspace.`,
    },
    'client_user.deleted': {
      label: $localize`:@@webhookEvent-client_user-deleted-label:Workspace member removed`,
      description: $localize`:@@webhookEvent-client_user-deleted-description:A user was removed from the members of a workspace.`,
    },
  };
}
