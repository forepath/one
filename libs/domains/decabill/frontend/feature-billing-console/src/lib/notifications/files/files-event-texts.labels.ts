import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function filesEventTexts(): WebhookEventTexts {
  return {
    'file.created': {
      label: $localize`:@@webhookEvent-file-created-label:File created`,
      description: $localize`:@@webhookEvent-file-created-description:A file was uploaded or generated and stored.`,
    },
  };
}
