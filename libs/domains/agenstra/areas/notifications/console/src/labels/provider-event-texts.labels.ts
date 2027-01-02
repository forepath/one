import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function providerEventTexts(): WebhookEventTexts {
  return {
    'provider.notice': {
      label: $localize`:@@webhookEvent-provider-notice-label:Provider notice`,
      description: $localize`:@@webhookEvent-provider-notice-description:A provisioning or import provider reported a notice, for example a quota that is running low.`,
    },
    'provider.notice_resolved': {
      label: $localize`:@@webhookEvent-provider-notice_resolved-label:Provider notice resolved`,
      description: $localize`:@@webhookEvent-provider-notice_resolved-description:A provisioning or import provider reported that the cause of an earlier warning or error notice cleared.`,
    },
  };
}
