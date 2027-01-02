import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function alertsEventTexts(): WebhookEventTexts {
  return {
    'alert.triggered': {
      label: $localize`:@@webhookEvent-alert-triggered-label:Alert started`,
      description: $localize`:@@webhookEvent-alert-triggered-description:Sent when an alert of a service starts.`,
    },
    'alert.resolved': {
      label: $localize`:@@webhookEvent-alert-resolved-label:Alert ended`,
      description: $localize`:@@webhookEvent-alert-resolved-description:Sent when an alert of a service ends.`,
    },
  };
}
