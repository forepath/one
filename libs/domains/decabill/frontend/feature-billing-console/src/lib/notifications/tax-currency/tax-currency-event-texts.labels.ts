import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function taxCurrencyEventTexts(): WebhookEventTexts {
  return {
    'oss.threshold_exceeded': {
      label: $localize`:@@webhookEvent-oss-threshold_exceeded-label:OSS threshold exceeded`,
      description: $localize`:@@webhookEvent-oss-threshold_exceeded-description:Sent when cross-border B2C sales in the EU exceed the OSS delivery threshold for the calendar year.`,
    },
    'vat_id.validation_failed': {
      label: $localize`:@@webhookEvent-vat_id-validation_failed-label:VAT ID validation failed`,
      description: $localize`:@@webhookEvent-vat_id-validation_failed-description:Sent when the VAT ID of a customer profile is found to be invalid.`,
    },
    'vat_id.validation_pending': {
      label: $localize`:@@webhookEvent-vat_id-validation_pending-label:VAT ID validation pending`,
      description: $localize`:@@webhookEvent-vat_id-validation_pending-description:Sent when the VAT ID of a customer profile is queued for validation.`,
    },
    'vat_id.validation_succeeded': {
      label: $localize`:@@webhookEvent-vat_id-validation_succeeded-label:VAT ID validated`,
      description: $localize`:@@webhookEvent-vat_id-validation_succeeded-description:Sent when the VAT ID of a customer profile is confirmed as valid.`,
    },
    'vat_id.validation_unavailable': {
      label: $localize`:@@webhookEvent-vat_id-validation_unavailable-label:VAT ID validation unavailable`,
      description: $localize`:@@webhookEvent-vat_id-validation_unavailable-description:Sent when the VAT ID of a customer profile cannot be validated because no validation service is available.`,
    },
  };
}
