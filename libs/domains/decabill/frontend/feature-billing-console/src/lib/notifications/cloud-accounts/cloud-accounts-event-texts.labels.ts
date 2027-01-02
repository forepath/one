import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function cloudAccountsEventTexts(): WebhookEventTexts {
  return {
    'customer_cloud_account.locked': {
      label: $localize`:@@webhookEvent-customer_cloud_account-locked-label:Customer cloud account locked`,
      description: $localize`:@@webhookEvent-customer_cloud_account-locked-description:Staff locked a customer cloud account.`,
    },
    'customer_cloud_account.unlocked': {
      label: $localize`:@@webhookEvent-customer_cloud_account-unlocked-label:Customer cloud account unlocked`,
      description: $localize`:@@webhookEvent-customer_cloud_account-unlocked-description:Staff unlocked a customer cloud account.`,
    },
  };
}
