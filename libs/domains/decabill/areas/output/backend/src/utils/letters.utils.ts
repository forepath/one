import { createHash } from 'node:crypto';

import type { DeliverableDocumentType } from '@decabill/output-api';
import { type PostalLetterRecipient, PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { resolveCountryDisplayName } from '@forepath/shared/backend/util-i18n';

import { ADDRESS_LINE_MAX_LENGTH } from '../constants/letters.constants';
import type { LetterEventType } from '../types/output-events.types';

const { SUBMITTED, ACTION_REQUIRED, SENT, DELIVERED, UNDELIVERABLE, CANCELLED } = PostalLetterStatus;
/** Letters that need attention can still be corrected at the postal service and posted afterwards. */
const ORDER: Record<PostalLetterStatus, number> = {
  [SUBMITTED]: 0,
  [ACTION_REQUIRED]: 1,
  [SENT]: 2,
  [DELIVERED]: 3,
  [UNDELIVERABLE]: 3,
  [CANCELLED]: 3,
};
const FINAL = 3;
const EVENTS: Record<string, LetterEventType> = {
  [SUBMITTED]: 'letter.submitted',
  [SENT]: 'letter.sent',
  [DELIVERED]: 'letter.delivered',
  [UNDELIVERABLE]: 'letter.undeliverable',
  [ACTION_REQUIRED]: 'letter.action_required',
  [CANCELLED]: 'letter.canceled',
};

/** Messages can arrive late or twice. They never move a letter back. */
export function canMoveLetter(current: PostalLetterStatus, next: PostalLetterStatus): boolean {
  return ORDER[current] !== FINAL && ORDER[next] > ORDER[current];
}

export function toLetterEventType(status: string): LetterEventType | null {
  return EVENTS[status] ?? null;
}

/** Key for the postal service, so that one sending never gives two letters. */
export function toLetterKey(documentType: DeliverableDocumentType, documentId: string, claimedAt: Date): string {
  return createHash('sha256').update(`${documentType}:${documentId}:${claimedAt.toISOString()}`).digest('hex');
}

/** In the order of the post: name, street, town, and the country in capitals when the letter goes abroad. */
export function formatRecipientLines(recipient: PostalLetterRecipient, senderCountry: string): string[] {
  const lines = [
    ...recipient.nameLines,
    ...recipient.streetLines,
    [recipient.postalCode, recipient.city].filter(Boolean).join(' '),
  ];

  if (recipient.country.toUpperCase() !== (senderCountry || '').toUpperCase()) {
    lines.push((resolveCountryDisplayName(recipient.country) ?? recipient.country).toUpperCase());
  }

  return lines
    .map((line) => line.replace(/\s+/g, ' ').trim().slice(0, ADDRESS_LINE_MAX_LENGTH))
    .filter((line) => line.length > 0);
}
