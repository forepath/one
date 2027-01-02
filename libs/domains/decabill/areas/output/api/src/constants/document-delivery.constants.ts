/** How a document reached the customer. Stored next to the date of sending. */
export const DocumentDeliveryChannel = {
  EMAIL: 'email',
  LETTER: 'letter',
  /** Somebody sent it outside Decabill and marked it as sent. */
  MANUAL: 'manual',
} as const;

export type DocumentDeliveryChannel = (typeof DocumentDeliveryChannel)[keyof typeof DocumentDeliveryChannel];

/** Documents that can be sent to customers. The values are stored with jobs and letters. */
export const DeliverableDocumentType = {
  INVOICE: 'invoice',
  CREDIT_NOTE: 'credit_note',
  OFFER: 'offer',
  DUNNING_NOTICE: 'dunning_notice',
  ORDER_CONFIRMATION: 'order_confirmation',
  /** The signed PDF of a completed document. */
  SIGNED_DOCUMENT: 'signed_document',
} as const;

export type DeliverableDocumentType = (typeof DeliverableDocumentType)[keyof typeof DeliverableDocumentType];

export const DELIVERABLE_DOCUMENT_TYPES: readonly DeliverableDocumentType[] = Object.values(DeliverableDocumentType);
