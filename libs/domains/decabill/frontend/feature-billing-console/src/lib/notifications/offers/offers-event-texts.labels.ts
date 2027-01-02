import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function offersEventTexts(): WebhookEventTexts {
  return {
    'offer.accepted': {
      label: $localize`:@@webhookEvent-offer-accepted-label:Offer accepted`,
      description: $localize`:@@webhookEvent-offer-accepted-description:An offer was accepted by the customer.`,
    },
    'offer.archived': {
      label: $localize`:@@webhookEvent-offer-archived-label:Offer archived`,
      description: $localize`:@@webhookEvent-offer-archived-description:An offer was archived.`,
    },
    'offer.created': {
      label: $localize`:@@webhookEvent-offer-created-label:Offer created`,
      description: $localize`:@@webhookEvent-offer-created-description:An offer was created.`,
    },
    'offer.declined': {
      label: $localize`:@@webhookEvent-offer-declined-label:Offer declined`,
      description: $localize`:@@webhookEvent-offer-declined-description:An offer was declined.`,
    },
    'offer.deleted': {
      label: $localize`:@@webhookEvent-offer-deleted-label:Offer deleted`,
      description: $localize`:@@webhookEvent-offer-deleted-description:An offer was deleted.`,
    },
    'offer.expired': {
      label: $localize`:@@webhookEvent-offer-expired-label:Offer expired`,
      description: $localize`:@@webhookEvent-offer-expired-description:A sent offer expired without an answer.`,
    },
    'offer.confirmation.sent': {
      label: $localize`:@@webhookEvent-offer-confirmation-sent-label:Order confirmation sent`,
      description: $localize`:@@webhookEvent-offer-confirmation-sent-description:The order confirmation of an accepted offer was sent to the customer.`,
    },
    'offer.invoice.held': {
      label: $localize`:@@webhookEvent-offer-invoice-held-label:Offer invoice held`,
      description: $localize`:@@webhookEvent-offer-invoice-held-description:The invoice of an accepted offer is held as a draft until its release date or until an admin issues it.`,
    },
    'offer.invoice.released': {
      label: $localize`:@@webhookEvent-offer-invoice-released-label:Offer invoice issued`,
      description: $localize`:@@webhookEvent-offer-invoice-released-description:A held invoice of an accepted offer was issued.`,
    },
    'offer.line.fulfilled': {
      label: $localize`:@@webhookEvent-offer-line-fulfilled-label:Offer line fulfilled`,
      description: $localize`:@@webhookEvent-offer-line-fulfilled-description:A line of an accepted offer was fulfilled, for example by creating its subscription.`,
    },
    'offer.line.fulfillment_failed': {
      label: $localize`:@@webhookEvent-offer-line-fulfillment_failed-label:Offer line fulfillment failed`,
      description: $localize`:@@webhookEvent-offer-line-fulfillment_failed-description:A line of an accepted offer could not be fulfilled.`,
    },
    'offer.revoked': {
      label: $localize`:@@webhookEvent-offer-revoked-label:Offer revoked`,
      description: $localize`:@@webhookEvent-offer-revoked-description:A sent offer was withdrawn and can no longer be accepted.`,
    },
    'offer.sent': {
      label: $localize`:@@webhookEvent-offer-sent-label:Offer sent`,
      description: $localize`:@@webhookEvent-offer-sent-description:An offer was sent to the customer.`,
    },
    'offer.updated': {
      label: $localize`:@@webhookEvent-offer-updated-label:Offer updated`,
      description: $localize`:@@webhookEvent-offer-updated-description:An offer was changed.`,
    },
  };
}
