import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function paymentsEventTexts(): WebhookEventTexts {
  return {
    'auto_billing.disabled': {
      label: $localize`:@@webhookEvent-auto_billing-disabled-label:Auto billing disabled`,
      description: $localize`:@@webhookEvent-auto_billing-disabled-description:Automatic billing was turned off for a customer profile.`,
    },
    'auto_billing.enabled': {
      label: $localize`:@@webhookEvent-auto_billing-enabled-label:Auto billing enabled`,
      description: $localize`:@@webhookEvent-auto_billing-enabled-description:Automatic billing was turned on for a customer profile.`,
    },
    'payment.auto_exhausted': {
      label: $localize`:@@webhookEvent-payment-auto_exhausted-label:Automatic payment attempts exhausted`,
      description: $localize`:@@webhookEvent-payment-auto_exhausted-description:Sent when all automatic payment attempts for an invoice have failed and no further retry is scheduled.`,
    },
    'payment.auto_initiated': {
      label: $localize`:@@webhookEvent-payment-auto_initiated-label:Automatic payment started`,
      description: $localize`:@@webhookEvent-payment-auto_initiated-description:Sent when an automatic payment for an invoice is started with the customer's stored payment method.`,
    },
    'payment.auto_retry_scheduled': {
      label: $localize`:@@webhookEvent-payment-auto_retry_scheduled-label:Automatic payment retry scheduled`,
      description: $localize`:@@webhookEvent-payment-auto_retry_scheduled-description:Sent when an automatic payment for an invoice failed and another attempt was scheduled.`,
    },
    'payment.failed': {
      label: $localize`:@@webhookEvent-payment-failed-label:Payment failed`,
      description: $localize`:@@webhookEvent-payment-failed-description:Sent when a payment for an invoice fails at the payment provider.`,
    },
    'payment.initiated': {
      label: $localize`:@@webhookEvent-payment-initiated-label:Payment started`,
      description: $localize`:@@webhookEvent-payment-initiated-description:Sent when a payment for an invoice is started with the payment provider.`,
    },
    'payment.refunded': {
      label: $localize`:@@webhookEvent-payment-refunded-label:Payment refunded`,
      description: $localize`:@@webhookEvent-payment-refunded-description:Sent when a payment for an invoice is refunded.`,
    },
    'payment.succeeded': {
      label: $localize`:@@webhookEvent-payment-succeeded-label:Payment succeeded`,
      description: $localize`:@@webhookEvent-payment-succeeded-description:Sent when a payment for an invoice is confirmed by the payment provider.`,
    },
    'payment_method.attached': {
      label: $localize`:@@webhookEvent-payment_method-attached-label:Payment method added`,
      description: $localize`:@@webhookEvent-payment_method-attached-description:Sent when a payment method is stored as a customer's default for automatic payments.`,
    },
  };
}
