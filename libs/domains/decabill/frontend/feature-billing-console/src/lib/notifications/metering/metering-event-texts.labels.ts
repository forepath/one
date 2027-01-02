import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function meteringEventTexts(): WebhookEventTexts {
  return {
    'meter.created': {
      label: $localize`:@@webhookEvent-meter-created-label:Meter created`,
      description: $localize`:@@webhookEvent-meter-created-description:A usage meter was added to the catalog.`,
    },
    'meter.deleted': {
      label: $localize`:@@webhookEvent-meter-deleted-label:Meter deleted`,
      description: $localize`:@@webhookEvent-meter-deleted-description:A usage meter was removed from the catalog.`,
    },
    'meter.updated': {
      label: $localize`:@@webhookEvent-meter-updated-label:Meter updated`,
      description: $localize`:@@webhookEvent-meter-updated-description:A usage meter in the catalog was changed.`,
    },
    'usage.deleted': {
      label: $localize`:@@webhookEvent-usage-deleted-label:Usage record deleted`,
      description: $localize`:@@webhookEvent-usage-deleted-description:Sent when a usage record of a subscription is deleted.`,
    },
    'usage.recorded': {
      label: $localize`:@@webhookEvent-usage-recorded-label:Usage recorded`,
      description: $localize`:@@webhookEvent-usage-recorded-description:Sent when usage is recorded for a subscription, for example on a usage meter.`,
    },
    'usage.updated': {
      label: $localize`:@@webhookEvent-usage-updated-label:Usage record updated`,
      description: $localize`:@@webhookEvent-usage-updated-description:Sent when a usage record of a subscription is changed.`,
    },
  };
}
