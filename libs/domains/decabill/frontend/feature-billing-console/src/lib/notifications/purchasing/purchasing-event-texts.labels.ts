import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function purchasingEventTexts(): WebhookEventTexts {
  return {
    'supplier_invoice.created': {
      label: $localize`:@@webhookEvent-supplier_invoice-created-label:Supplier invoice created`,
      description: $localize`:@@webhookEvent-supplier_invoice-created-description:Sent when a supplier invoice is recorded.`,
    },
    'supplier_invoice.deleted': {
      label: $localize`:@@webhookEvent-supplier_invoice-deleted-label:Supplier invoice deleted`,
      description: $localize`:@@webhookEvent-supplier_invoice-deleted-description:Sent when a supplier invoice is deleted.`,
    },
    'supplier_invoice.document_uploaded': {
      label: $localize`:@@webhookEvent-supplier_invoice-document_uploaded-label:Supplier invoice document uploaded`,
      description: $localize`:@@webhookEvent-supplier_invoice-document_uploaded-description:Sent when the document of a supplier invoice is uploaded.`,
    },
    'supplier_invoice.issued': {
      label: $localize`:@@webhookEvent-supplier_invoice-issued-label:Supplier invoice booked`,
      description: $localize`:@@webhookEvent-supplier_invoice-issued-description:Sent when a supplier invoice is finalized and booked into the ledger.`,
    },
    'supplier_invoice.marked_paid': {
      label: $localize`:@@webhookEvent-supplier_invoice-marked_paid-label:Supplier invoice marked as paid`,
      description: $localize`:@@webhookEvent-supplier_invoice-marked_paid-description:Sent when a supplier invoice is marked as paid.`,
    },
    'supplier_invoice.marked_unpaid': {
      label: $localize`:@@webhookEvent-supplier_invoice-marked_unpaid-label:Supplier invoice marked as unpaid`,
      description: $localize`:@@webhookEvent-supplier_invoice-marked_unpaid-description:Sent when a supplier invoice that was marked as paid is marked as unpaid again.`,
    },
    'supplier_invoice.updated': {
      label: $localize`:@@webhookEvent-supplier_invoice-updated-label:Supplier invoice updated`,
      description: $localize`:@@webhookEvent-supplier_invoice-updated-description:Sent when the details of a supplier invoice are changed.`,
    },
    'supplier_invoice.voided': {
      label: $localize`:@@webhookEvent-supplier_invoice-voided-label:Supplier invoice voided`,
      description: $localize`:@@webhookEvent-supplier_invoice-voided-description:Sent when a booked supplier invoice is voided.`,
    },
    'supplier_profile.created': {
      label: $localize`:@@webhookEvent-supplier_profile-created-label:Supplier profile created`,
      description: $localize`:@@webhookEvent-supplier_profile-created-description:Sent when a supplier profile is created.`,
    },
    'supplier_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_added-label:Supplier custom data added`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_added-description:Sent when a custom data entry is added to a supplier profile.`,
    },
    'supplier_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_deleted-label:Supplier custom data deleted`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_deleted-description:Sent when a custom data entry is deleted from a supplier profile.`,
    },
    'supplier_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_updated-label:Supplier custom data updated`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_updated-description:Sent when a custom data entry of a supplier profile is changed.`,
    },
    'supplier_profile.deleted': {
      label: $localize`:@@webhookEvent-supplier_profile-deleted-label:Supplier profile deleted`,
      description: $localize`:@@webhookEvent-supplier_profile-deleted-description:Sent when a supplier profile is deleted.`,
    },
    'supplier_profile.updated': {
      label: $localize`:@@webhookEvent-supplier_profile-updated-label:Supplier profile updated`,
      description: $localize`:@@webhookEvent-supplier_profile-updated-description:Sent when the details of a supplier profile are changed.`,
    },
  };
}
