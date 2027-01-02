import type { DocumentSigningConfirmation, DocumentSigningTarget } from '@decabill/documents-api';

/** Both open the same document in the same way. */
export function isSameSigningTarget(a: DocumentSigningTarget | null, b: DocumentSigningTarget | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;

  return a.kind === 'public'
    ? a.token === (b as { token: string }).token
    : a.documentId === (b as { documentId: string }).documentId;
}

/** The confirmation can still be used (a minute of slack for the request). */
export function isConfirmationUsable(confirmation: DocumentSigningConfirmation | null, now = Date.now()): boolean {
  return !!confirmation && Date.parse(confirmation.expiresAt) - 60_000 > now;
}
