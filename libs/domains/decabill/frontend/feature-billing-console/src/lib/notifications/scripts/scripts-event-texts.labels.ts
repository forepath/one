import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function scriptsEventTexts(): WebhookEventTexts {
  return {
    'script.created': {
      label: $localize`:@@webhookEvent-script-created-label:Script created`,
      description: $localize`:@@webhookEvent-script-created-description:Sent when a script is added to the catalog, including the integrated script of a newly loaded integrated stack.`,
    },
    'script.deleted': {
      label: $localize`:@@webhookEvent-script-deleted-label:Script deleted`,
      description: $localize`:@@webhookEvent-script-deleted-description:Sent when an admin script is deleted from the catalog.`,
    },
    'script.updated': {
      label: $localize`:@@webhookEvent-script-updated-label:Script updated`,
      description: $localize`:@@webhookEvent-script-updated-description:Sent when the settings of a script are changed.`,
    },
  };
}
