import type { SettlementNotificationContext, DocumentSentContext } from '../types/event-context.types';

export function toSettlementContextPayload(context: SettlementNotificationContext): Record<string, unknown> {
  return {
    source: context.source,
    bankTransactionId: context.bankTransactionId ?? null,
    matchMode: context.matchMode ?? null,
  };
}

export function toDocumentSentPayload(context: DocumentSentContext): Record<string, unknown> {
  return {
    channel: context.channel,
    sentAt: toIsoString(context.sentAt),
    spoolJobId: context.spoolJobId ?? null,
    supplementary: context.supplementary === true,
  };
}

/** Dates as ISO text, other values as they are. */
export function toIsoString(value: Date | string | null | undefined): string | null {
  if (value == null) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
}
