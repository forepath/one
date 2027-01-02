import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function provisioningEventTexts(): WebhookEventTexts {
  return {
    'client.deprovision_failed': {
      label: $localize`:@@webhookEvent-client-deprovision_failed-label:Workspace deprovisioning failed`,
      description: $localize`:@@webhookEvent-client-deprovision_failed-description:The provisioned server of a deleted workspace could not be removed at its provider.`,
    },
  };
}
