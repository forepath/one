import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function invoicesEventTexts(): WebhookEventTexts {
  return {
    'credit_note.created': {
      label: $localize`:@@webhookEvent-credit_note-created-label:Credit note created`,
      description: $localize`:@@webhookEvent-credit_note-created-description:A credit note was created for an invoice.`,
    },
    'invoice.created': {
      label: $localize`:@@webhookEvent-invoice-created-label:Invoice created`,
      description: $localize`:@@webhookEvent-invoice-created-description:An invoice was created as a draft.`,
    },
    'invoice.credited': {
      label: $localize`:@@webhookEvent-invoice-credited-label:Invoice credited`,
      description: $localize`:@@webhookEvent-invoice-credited-description:An invoice was settled by a credit instead of a payment.`,
    },
    'invoice.deleted': {
      label: $localize`:@@webhookEvent-invoice-deleted-label:Invoice deleted`,
      description: $localize`:@@webhookEvent-invoice-deleted-description:A draft invoice was deleted.`,
    },
    'invoice.issued': {
      label: $localize`:@@webhookEvent-invoice-issued-label:Invoice issued`,
      description: $localize`:@@webhookEvent-invoice-issued-description:An invoice was issued with its final number and document.`,
    },
    'invoice.overdue': {
      label: $localize`:@@webhookEvent-invoice-overdue-label:Invoice overdue`,
      description: $localize`:@@webhookEvent-invoice-overdue-description:An issued invoice passed its due date without being paid.`,
    },
    'invoice.paid': {
      label: $localize`:@@webhookEvent-invoice-paid-label:Invoice paid`,
      description: $localize`:@@webhookEvent-invoice-paid-description:An invoice was fully paid.`,
    },
    'invoice.refunded': {
      label: $localize`:@@webhookEvent-invoice-refunded-label:Invoice refunded`,
      description: $localize`:@@webhookEvent-invoice-refunded-description:A payment of an invoice was refunded to the customer.`,
    },
    'invoice.sent': {
      label: $localize`:@@webhookEvent-invoice-sent-label:Invoice sent`,
      description: $localize`:@@webhookEvent-invoice-sent-description:An invoice or credit note was sent to the customer.`,
    },
    'invoice.settlement_recorded': {
      label: $localize`:@@webhookEvent-invoice-settlement_recorded-label:Invoice settlement recorded`,
      description: $localize`:@@webhookEvent-invoice-settlement_recorded-description:A payment, credit or write-off was recorded on an invoice.`,
    },
    'invoice.tax_mode_applied': {
      label: $localize`:@@webhookEvent-invoice-tax_mode_applied-label:Invoice tax mode applied`,
      description: $localize`:@@webhookEvent-invoice-tax_mode_applied-description:An invoice was issued with a special tax treatment, such as reverse charge or OSS.`,
    },
    'invoice.unpaid': {
      label: $localize`:@@webhookEvent-invoice-unpaid-label:Invoice unpaid`,
      description: $localize`:@@webhookEvent-invoice-unpaid-description:A settled invoice became open again, for example after a payment was reversed.`,
    },
    'invoice.updated': {
      label: $localize`:@@webhookEvent-invoice-updated-label:Invoice updated`,
      description: $localize`:@@webhookEvent-invoice-updated-description:A draft invoice was changed.`,
    },
    'invoice.voided': {
      label: $localize`:@@webhookEvent-invoice-voided-label:Invoice voided`,
      description: $localize`:@@webhookEvent-invoice-voided-description:An issued invoice was voided.`,
    },
    'invoice.written_off': {
      label: $localize`:@@webhookEvent-invoice-written_off-label:Invoice written off`,
      description: $localize`:@@webhookEvent-invoice-written_off-description:The open amount of an invoice was written off as uncollectible.`,
    },
  };
}
