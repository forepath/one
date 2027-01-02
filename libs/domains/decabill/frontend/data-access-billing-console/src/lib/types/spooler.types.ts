/** Customer profile: `letter` posts documents in addition to the email (only while letters are available). */
export type CustomerDeliveryPreference = 'email' | 'letter';

/** `POST …/mark-sent`: when the document was sent outside Decabill (ISO date / datetime; default now). */
export interface MarkDocumentSentDto {
  sentAt?: string;
}
