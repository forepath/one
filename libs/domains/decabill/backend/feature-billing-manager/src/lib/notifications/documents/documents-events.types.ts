import type { BillingNotificationEventType } from '../billing-notification.events';

/** Fields of a document the webhook payloads read (the document entity fits). */
export interface DocumentWebhookSource {
  id: string;
  number: string;
  status: string;
  language?: string | null;
  source?: string | null;
  templateId?: string | null;
  templateVersionId?: string | null;
  customerUserId?: string | null;
  sentAt?: Date | string | null;
  expiresAt?: Date | string | null;
  completedAt?: Date | string | null;
  finalStoredFileId?: string | null;
}

/** Fields of a document party the webhook payloads read (the party entity fits). */
export interface DocumentPartyWebhookSource {
  id: string;
  roleKey?: string | null;
  kind: string;
  action: string;
  status: string;
  signingOrder: number;
  userId?: string | null;
  method?: string | null;
}

/** Party counters of a document webhook. */
export interface DocumentPartyCounts {
  signers: number;
  signed: number;
  copyRecipients?: number;
}

export type DocumentsEventType = Extract<
  BillingNotificationEventType,
  | `reference_document.${string}`
  | `document.${string}`
  | `document_template.${string}`
  | `document_building_block.${string}`
>;
