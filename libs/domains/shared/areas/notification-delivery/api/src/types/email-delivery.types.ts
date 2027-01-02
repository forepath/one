export interface EmailAttachmentRef {
  storageKey: string;
  filename: string;
}

export interface EmailPublishContext {
  eventType: string;
  scopeKey: string;
  to: string;
  /** Copies. Duplicates and the address in `to` are dropped. */
  cc?: string[];
  templateKey: string;
  templateContext: Record<string, unknown>;
  attachments?: EmailAttachmentRef[];
  /** Language of the email. Without it the default language of the application applies. */
  language?: string;
  correlationId?: string;
}

export interface EmailDelivery {
  /** Puts the email into the queue. */
  publish(email: EmailPublishContext): Promise<void>;
}

/** Reads the files of an email. The application checks that they belong to the tenant. */
export interface EmailAttachments {
  resolve(refs: EmailAttachmentRef[]): Promise<{ filename: string; content: Uint8Array }[]>;
}
