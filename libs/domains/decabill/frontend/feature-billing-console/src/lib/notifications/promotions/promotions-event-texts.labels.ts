import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function promotionsEventTexts(): WebhookEventTexts {
  return {
    'promotion.created': {
      label: $localize`:@@webhookEvent-promotion-created-label:Promotion created`,
      description: $localize`:@@webhookEvent-promotion-created-description:Sent when a promotion is created.`,
    },
    'promotion.deactivated': {
      label: $localize`:@@webhookEvent-promotion-deactivated-label:Promotion deactivated`,
      description: $localize`:@@webhookEvent-promotion-deactivated-description:Sent when a promotion is deactivated and can no longer be redeemed.`,
    },
    'promotion.redemption.created': {
      label: $localize`:@@webhookEvent-promotion-redemption-created-label:Promotion redeemed`,
      description: $localize`:@@webhookEvent-promotion-redemption-created-description:Sent when a customer redeems a promotion.`,
    },
    'promotion.updated': {
      label: $localize`:@@webhookEvent-promotion-updated-label:Promotion updated`,
      description: $localize`:@@webhookEvent-promotion-updated-description:Sent when the settings of a promotion are changed.`,
    },
  };
}
