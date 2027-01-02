import type {
  DocumentPartyCounts,
  DocumentPartyWebhookSource,
  DocumentWebhookSource,
} from '../types/documents-events.types';

const toIsoString = (value: Date | string | null | undefined): string | null =>
  value instanceof Date ? value.toISOString() : (value ?? null);

/**
 * Documents and signatures: ids, numbers, states, counts and the short Document ID of the final file only. Never the
 * title, names, emails, field values, decline or void reasons, IPs or signature evidence.
 */
export function toDocumentWebhookPayload(
  document: DocumentWebhookSource,
  extra: { counts?: DocumentPartyCounts; documentIdShort?: string | null; channel?: string | null } = {},
): Record<string, unknown> {
  return {
    documentId: document.id,
    number: document.number,
    status: document.status,
    language: document.language ?? null,
    source: document.source ?? null,
    templateId: document.templateId ?? null,
    templateVersionId: document.templateVersionId ?? null,
    customerUserId: document.customerUserId ?? null,
    sentAt: toIsoString(document.sentAt),
    expiresAt: toIsoString(document.expiresAt),
    completedAt: toIsoString(document.completedAt),
    ...(extra.counts ? { counts: { ...extra.counts } } : {}),
    ...(extra.documentIdShort ? { documentIdShort: extra.documentIdShort } : {}),
    ...(extra.channel ? { channel: extra.channel } : {}),
  };
}

/** A party event: the document payload plus the party's id, role, kind, state and account id (no name or email). */
export function toDocumentPartyWebhookPayload(
  document: DocumentWebhookSource,
  party: DocumentPartyWebhookSource,
  counts?: DocumentPartyCounts,
): Record<string, unknown> {
  return {
    ...toDocumentWebhookPayload(document, { counts }),
    partyId: party.id,
    roleKey: party.roleKey ?? null,
    kind: party.kind,
    action: party.action,
    partyStatus: party.status,
    signingOrder: party.signingOrder,
    userId: party.userId ?? null,
    method: party.method ?? null,
  };
}
