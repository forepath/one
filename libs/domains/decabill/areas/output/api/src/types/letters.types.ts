import type { DeliverableDocumentType } from '../constants/document-delivery.constants';

import type { SpooledDeliveryChannel } from './spool-jobs.types';

/** Whether letters can be sent in the tenant, and with which service. */
export interface PostalAvailability {
  available: boolean;
  provider: string | null;
  providerName: string | null;
}

export interface SendDocumentRequest {
  documentType: DeliverableDocumentType;
  documentId: string;
  channel: SpooledDeliveryChannel;
  adminUserId?: string;
}

export interface PreferredLetterRequest {
  documentType: DeliverableDocumentType;
  documentId: string;
  documentNumber: string;
  userId: string;
  adminUserId?: string | null;
}
