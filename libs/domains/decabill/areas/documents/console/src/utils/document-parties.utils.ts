import type { AdminDocumentDetail, AdminDocumentParty, DocumentSigningField } from '@decabill/documents-api';

import type { DocumentDraft, DocumentPartyDraft } from '../types/document-drafts.types';

/** The employee has to sign this document now. */
export function findOwnSigningParty(
  document: AdminDocumentDetail | null,
  userId: string | undefined,
): AdminDocumentParty | null {
  if (document?.status !== 'in_progress' || !userId) return null;

  return (
    document.parties.find(
      (party) =>
        party.kind === 'employee' &&
        party.userId === userId &&
        (party.status === 'invited' || party.status === 'viewed'),
    ) ?? null
  );
}

/** A customer of a customer-owned link who is not a party of the draft yet. */
export function findSuggestedCustomer(
  document: AdminDocumentDetail | null,
  draft: DocumentDraft | null,
): string | null {
  const userId = document?.status === 'draft' ? document.customerUserId : null;

  return userId && draft && !draft.parties.some((party) => party.userId === userId) ? userId : null;
}

/** The suggested customer signs with the first role that nobody has, otherwise gets a copy. */
export function suggestedPartyOf({ definition, parties }: DocumentDraft, userId: string): DocumentPartyDraft {
  const taken = new Set(parties.map((party) => party.roleKey));
  const roleKey = definition.roles.find(({ key }) => !taken.has(key))?.key ?? null;

  return {
    kind: 'customer',
    action: roleKey ? 'sign' : 'cc',
    roleKey,
    userId,
    name: '',
    email: '',
    company: '',
    address: '',
    signingOrder: 1,
  };
}

/** All fields of the document, with those of the party marked that signs on paper. */
export function paperFieldsOf(
  document: AdminDocumentDetail | null,
  party: AdminDocumentParty | null,
): DocumentSigningField[] {
  return (document?.fields ?? []).map(({ fieldKey, type, roleKey, required, areas }) => ({
    key: fieldKey,
    type,
    roleKey,
    required,
    areas,
    value: null,
    own: !!party && roleKey === party.roleKey,
  }));
}
