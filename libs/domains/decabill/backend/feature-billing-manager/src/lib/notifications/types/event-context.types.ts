/** How a bank line was matched (payload `matchMode`). */
export type BankMatchMode = 'manual' | 'auto' | 'rule';

/**
 * Origin of a settlement-driven status change (payload fields `source`, `bankTransactionId`, `matchMode`), e.g.
 * `bank_match` or `processor_sync` (the settlement source).
 */
export type SettlementNotificationContext = {
  source: string;
  bankTransactionId?: string | null;
  matchMode?: BankMatchMode | null;
};

/** Channel a document was sent on (`manual` = marked as sent outside Decabill). */
export type DocumentSentChannel = 'email' | 'letter' | 'manual';

export type DocumentSentContext = {
  channel: DocumentSentChannel;
  sentAt: Date | string;
  spoolJobId?: string | null;
  /** Letter posted in addition to the email (customer preference); the document's sent state is the email's. */
  supplementary?: boolean;
};
