import type { DocumentSent, LetterCover } from '@decabill/output-api';

import type { DocumentSentContext } from '../notifications/types/event-context.types';

interface PrintedDocument {
  customerOrderReference?: string | null;
  language?: string | null;
}

export function toLetterCover(
  document: PrintedDocument | null | undefined,
  language: string | null | undefined = document?.language,
): LetterCover {
  return { customerReference: document?.customerOrderReference ?? null, language: language ?? null };
}

/** Tells others that a document was sent. It is sent, whether they hear of it or not. */
export function publishDocumentSent(
  { channel, sentAt, spoolJobId, supplementary }: DocumentSent,
  publish: (context: DocumentSentContext) => void,
): void {
  try {
    publish({ channel, sentAt, spoolJobId, supplementary });
  } catch {
    // See above
  }
}

/** Process and sentence for the audit log. Letters have their own process. */
export function describeDocumentSent(
  { channel }: DocumentSent,
  process: string,
  document: string,
): { process: string; level: 'info'; message: string } {
  const isLetter = channel === 'letter';

  return {
    process: isLetter ? `${process}_letter` : process,
    level: 'info',
    message: `Sent ${document} to the customer${isLetter ? ' as a letter' : ''}`,
  };
}
