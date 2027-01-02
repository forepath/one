import { DocumentPartyKind } from '@decabill/documents-api';

/** Page of the console where somebody with an account signs. */
export function documentSigningPath(document: { id: string }, party: { kind: string }): string {
  return party.kind === DocumentPartyKind.EMPLOYEE
    ? `/administration/documents/${document.id}/sign`
    : `/documents/${document.id}/sign`;
}

/** Public page that checks a Document ID. */
export const documentVerifyUrl = (frontendUrl: string, documentIdShort: string): string =>
  `${frontendUrl}/verify?documentId=${encodeURIComponent(documentIdShort)}`;

/** Where somebody signs: the personal link (or its token) of people without an account, otherwise the console. */
export function documentSigningUrl(
  frontendUrl: string,
  document: { id: string },
  party: { kind: string },
  signingLink?: string,
): string {
  const link = signingLink?.trim();

  if (link) {
    return /^https?:\/\//i.test(link) ? link : `${frontendUrl}/sign/${encodeURIComponent(link)}`;
  }

  return `${frontendUrl}${documentSigningPath(document, party)}`;
}
