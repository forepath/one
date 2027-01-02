import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function documentsEventTexts(): WebhookEventTexts {
  return {
    'document.created': {
      label: $localize`:@@webhookEvent-document-created-label:Document created`,
      description: $localize`:@@webhookEvent-document-created-description:Sent when a signable document (draft) is created.`,
    },
    'document.updated': {
      label: $localize`:@@webhookEvent-document-updated-label:Document updated`,
      description: $localize`:@@webhookEvent-document-updated-description:Sent when a draft document is changed.`,
    },
    'document.deleted': {
      label: $localize`:@@webhookEvent-document-deleted-label:Document deleted`,
      description: $localize`:@@webhookEvent-document-deleted-description:Sent when a draft document is deleted.`,
    },
    'document.sent': {
      label: $localize`:@@webhookEvent-document-sent-label:Document sent for signature`,
      description: $localize`:@@webhookEvent-document-sent-description:Sent when a document is frozen, archived and the first signers are invited.`,
    },
    'document.completed': {
      label: $localize`:@@webhookEvent-document-completed-label:Document completed`,
      description: $localize`:@@webhookEvent-document-completed-description:Sent when every signer signed and the final signed PDF with its protocol pages was archived.`,
    },
    'document.declined': {
      label: $localize`:@@webhookEvent-document-declined-label:Document declined`,
      description: $localize`:@@webhookEvent-document-declined-description:Sent when a signer declines a document; it will not be completed.`,
    },
    'document.voided': {
      label: $localize`:@@webhookEvent-document-voided-label:Document voided`,
      description: $localize`:@@webhookEvent-document-voided-description:Sent when the sender withdraws a document; its signing links become invalid.`,
    },
    'document.expired': {
      label: $localize`:@@webhookEvent-document-expired-label:Document expired`,
      description: $localize`:@@webhookEvent-document-expired-description:Sent when a document was not signed by everyone before its deadline.`,
    },
    'document.delivered': {
      label: $localize`:@@webhookEvent-document-delivered-label:Signed document delivered`,
      description: $localize`:@@webhookEvent-document-delivered-description:Sent when the final signed document was sent to the customer by email or letter.`,
    },
    'document.party.invited': {
      label: $localize`:@@webhookEvent-document-party-invited-label:Signer invited`,
      description: $localize`:@@webhookEvent-document-party-invited-description:Sent when a party is invited to sign a document.`,
    },
    'document.party.viewed': {
      label: $localize`:@@webhookEvent-document-party-viewed-label:Document opened by a signer`,
      description: $localize`:@@webhookEvent-document-party-viewed-description:Sent when an invited signer opens a document for the first time.`,
    },
    'document.party.signed': {
      label: $localize`:@@webhookEvent-document-party-signed-label:Document signed by a party`,
      description: $localize`:@@webhookEvent-document-party-signed-description:Sent when a party signs a document (electronically or on paper).`,
    },
    'document.party.declined': {
      label: $localize`:@@webhookEvent-document-party-declined-label:Signature declined by a party`,
      description: $localize`:@@webhookEvent-document-party-declined-description:Sent when a party declines to sign a document.`,
    },
    'document_template.version_published': {
      label: $localize`:@@webhookEvent-document_template-version_published-label:Document template version published`,
      description: $localize`:@@webhookEvent-document_template-version_published-description:Sent when a new version of a document template is published and archived.`,
    },
    'document_building_block.version_published': {
      label: $localize`:@@webhookEvent-document_building_block-version_published-label:Building block version published`,
      description: $localize`:@@webhookEvent-document_building_block-version_published-description:Sent when a new version of a text building block is published.`,
    },
    'reference_document.deleted': {
      label: $localize`:@@webhookEvent-reference_document-deleted-label:Reference document deleted`,
      description: $localize`:@@webhookEvent-reference_document-deleted-description:Sent when a document backing a customer reference or a supplier invoice is deleted.`,
    },
    'reference_document.uploaded': {
      label: $localize`:@@webhookEvent-reference_document-uploaded-label:Reference document uploaded`,
      description: $localize`:@@webhookEvent-reference_document-uploaded-description:Sent when a document (e.g. a signed purchase order) is uploaded for a customer reference or a supplier invoice.`,
    },
  };
}
