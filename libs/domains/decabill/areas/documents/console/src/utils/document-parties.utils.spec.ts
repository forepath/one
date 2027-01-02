import type { AdminDocumentDetail, AdminDocumentParty } from '@decabill/documents-api';

import type { DocumentDraft } from '../types/document-drafts.types';

import { findOwnSigningParty, findSuggestedCustomer, paperFieldsOf, suggestedPartyOf } from './document-parties.utils';

describe('parties of a document', () => {
  const document = (patch: object): AdminDocumentDetail =>
    ({ status: 'draft', customerUserId: 'c1', parties: [], fields: [], ...patch }) as unknown as AdminDocumentDetail;
  const draft = (patch: object): DocumentDraft =>
    ({ parties: [], definition: { roles: [{ key: 'client' }] }, ...patch }) as unknown as DocumentDraft;

  it('finds the employee who has to sign now', () => {
    const parties = [
      { id: 'p1', kind: 'employee', userId: 'u1', status: 'signed' },
      { id: 'p2', kind: 'employee', userId: 'u1', status: 'viewed' },
    ];

    expect(findOwnSigningParty(document({ status: 'in_progress', parties }), 'u1')?.id).toBe('p2');
    expect(findOwnSigningParty(document({ status: 'in_progress', parties }), 'u2')).toBeNull();
    expect(findOwnSigningParty(document({ parties }), 'u1')).toBeNull();
    expect(findOwnSigningParty(null, undefined)).toBeNull();
  });

  it('suggests the customer of a link until it is a party', () => {
    expect(findSuggestedCustomer(document({}), draft({}))).toBe('c1');
    expect(findSuggestedCustomer(document({}), draft({ parties: [{ userId: 'c1' }] }))).toBeNull();
    expect(findSuggestedCustomer(document({ status: 'completed' }), draft({}))).toBeNull();
  });

  it('gives the suggested customer a free role, otherwise a copy', () => {
    expect(suggestedPartyOf(draft({}), 'c1')).toMatchObject({ action: 'sign', roleKey: 'client', userId: 'c1' });
    expect(suggestedPartyOf(draft({ parties: [{ roleKey: 'client' }] }), 'c1')).toMatchObject({
      action: 'cc',
      roleKey: null,
    });
  });

  it('marks the fields of the party that signs on paper', () => {
    const fields = [
      { fieldKey: 'f1', type: 'signature', roleKey: 'client', required: true, areas: [] },
      { fieldKey: 'f2', type: 'signature', roleKey: 'provider', required: true, areas: [] },
    ];

    expect(
      paperFieldsOf(document({ fields }), { roleKey: 'client' } as AdminDocumentParty).map(({ key, own }) => [
        key,
        own,
      ]),
    ).toEqual([
      ['f1', true],
      ['f2', false],
    ]);
  });
});
