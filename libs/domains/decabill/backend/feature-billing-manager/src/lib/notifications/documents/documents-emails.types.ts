import type { EmailParty } from '@decabill/notifications-api';

/** Somebody who takes part in a document. */
export interface DocumentEmailParty extends EmailParty {
  id: string;
}

/** Document and recipient of an email about it. */
export interface DocumentEmailInput {
  document: {
    id: string;
    number: string;
    title: string;
    language?: string | null;
    message?: string | null;
    expiresAt?: Date | null;
  };
  party: DocumentEmailParty;
}
