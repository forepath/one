import {
  DELIVERABLE_DOCUMENT_TYPES,
  type DocumentSendPayload,
  permanentSpoolError,
  type SpooledJob,
} from '@decabill/output-api';

/** Checks the stored input of a job that sends a document. */
export function readDocumentSendPayload({ documentId, payload }: SpooledJob): DocumentSendPayload {
  const { documentType, channel, claimedAt } = payload as Partial<DocumentSendPayload>;

  if (
    !documentId ||
    !documentType ||
    !DELIVERABLE_DOCUMENT_TYPES.includes(documentType) ||
    (channel !== 'email' && channel !== 'letter') ||
    typeof claimedAt !== 'string'
  ) {
    throw permanentSpoolError('Invalid document send job');
  }

  return payload as DocumentSendPayload;
}
