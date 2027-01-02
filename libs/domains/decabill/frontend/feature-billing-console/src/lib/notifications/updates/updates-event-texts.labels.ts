import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function updatesEventTexts(): WebhookEventTexts {
  return {
    'system_update.completed': {
      label: $localize`:@@webhookEvent-system_update-completed-label:System update completed`,
      description: $localize`:@@webhookEvent-system_update-completed-description:A package update, installation or removal finished on a service.`,
    },
    'system_update.failed': {
      label: $localize`:@@webhookEvent-system_update-failed-label:System update failed`,
      description: $localize`:@@webhookEvent-system_update-failed-description:A package update, installation or removal failed on a service.`,
    },
  };
}
