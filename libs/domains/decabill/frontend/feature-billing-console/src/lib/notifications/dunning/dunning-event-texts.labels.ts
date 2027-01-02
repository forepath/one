import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function dunningEventTexts(): WebhookEventTexts {
  return {
    'collection_case.closed': {
      label: $localize`:@@webhookEvent-collection_case-closed-label:Collection case closed`,
      description: $localize`:@@webhookEvent-collection_case-closed-description:A debt collection case was closed.`,
    },
    'collection_case.created': {
      label: $localize`:@@webhookEvent-collection_case-created-label:Collection case created`,
      description: $localize`:@@webhookEvent-collection_case-created-description:An overdue invoice was handed over to debt collection and a collection case was opened.`,
    },
    'collection_case.failed': {
      label: $localize`:@@webhookEvent-collection_case-failed-label:Collection case submission failed`,
      description: $localize`:@@webhookEvent-collection_case-failed-description:A collection case could not be submitted to the debt collection provider.`,
    },
    'collection_case.payout_recorded': {
      label: $localize`:@@webhookEvent-collection_case-payout_recorded-label:Collection payout recorded`,
      description: $localize`:@@webhookEvent-collection_case-payout_recorded-description:A payout from the debt collection agency was recorded on a collection case.`,
    },
    'collection_case.submitted': {
      label: $localize`:@@webhookEvent-collection_case-submitted-label:Collection case submitted`,
      description: $localize`:@@webhookEvent-collection_case-submitted-description:A collection case was submitted to the debt collection provider.`,
    },
    'dunning_case.charges_waived': {
      label: $localize`:@@webhookEvent-dunning_case-charges_waived-label:Dunning charges waived`,
      description: $localize`:@@webhookEvent-dunning_case-charges_waived-description:The dunning fees and interest of a dunning case were waived.`,
    },
    'dunning_case.closed': {
      label: $localize`:@@webhookEvent-dunning_case-closed-label:Dunning case closed`,
      description: $localize`:@@webhookEvent-dunning_case-closed-description:A dunning case was closed, for example because the invoice was paid.`,
    },
    'dunning_case.paused': {
      label: $localize`:@@webhookEvent-dunning_case-paused-label:Dunning case paused`,
      description: $localize`:@@webhookEvent-dunning_case-paused-description:A dunning case was paused, so no further dunning notices are issued for now.`,
    },
    'dunning_case.resumed': {
      label: $localize`:@@webhookEvent-dunning_case-resumed-label:Dunning case resumed`,
      description: $localize`:@@webhookEvent-dunning_case-resumed-description:A paused dunning case was resumed.`,
    },
    'dunning_level.updated': {
      label: $localize`:@@webhookEvent-dunning_level-updated-label:Dunning levels updated`,
      description: $localize`:@@webhookEvent-dunning_level-updated-description:The dunning levels were saved or reset to their defaults.`,
    },
    'dunning_notice.issued': {
      label: $localize`:@@webhookEvent-dunning_notice-issued-label:Dunning notice issued`,
      description: $localize`:@@webhookEvent-dunning_notice-issued-description:A dunning notice was issued for an overdue invoice.`,
    },
    'dunning_notice.sent': {
      label: $localize`:@@webhookEvent-dunning_notice-sent-label:Dunning notice sent`,
      description: $localize`:@@webhookEvent-dunning_notice-sent-description:A dunning notice was sent to the customer.`,
    },
    'letter.action_required': {
      label: $localize`:@@webhookEvent-letter-action_required-label:Letter needs action`,
      description: $localize`:@@webhookEvent-letter-action_required-description:A postal letter cannot proceed until an issue with it is resolved.`,
    },
    'letter.canceled': {
      label: $localize`:@@webhookEvent-letter-canceled-label:Letter canceled`,
      description: $localize`:@@webhookEvent-letter-canceled-description:A postal letter was canceled before it was sent.`,
    },
    'letter.delivered': {
      label: $localize`:@@webhookEvent-letter-delivered-label:Letter delivered`,
      description: $localize`:@@webhookEvent-letter-delivered-description:A postal letter was delivered to the recipient.`,
    },
    'letter.sent': {
      label: $localize`:@@webhookEvent-letter-sent-label:Letter sent`,
      description: $localize`:@@webhookEvent-letter-sent-description:A postal letter was printed and handed over to the postal service.`,
    },
    'letter.submitted': {
      label: $localize`:@@webhookEvent-letter-submitted-label:Letter submitted`,
      description: $localize`:@@webhookEvent-letter-submitted-description:A postal letter was submitted to the letter service.`,
    },
    'letter.undeliverable': {
      label: $localize`:@@webhookEvent-letter-undeliverable-label:Letter undeliverable`,
      description: $localize`:@@webhookEvent-letter-undeliverable-description:A postal letter could not be delivered to the recipient.`,
    },
  };
}
