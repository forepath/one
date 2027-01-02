import { DocumentPartyKind, DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';

import { createSigningFixture } from '../../testing/signing-fixture.testing';
import { clone } from '../../testing/signing-rows.testing';

describe('DocumentSigningSessionsService', () => {
  let f: ReturnType<typeof createSigningFixture>;

  beforeEach(() => {
    f = createSigningFixture();
  });

  it('marks invited parties as viewed when they open the session', async () => {
    await f.invitations.startSigning('doc-1');

    const session = await f.sessions.getSession(
      clone(f.doc()),
      clone(f.stored('emp')),
      clone(f.repository.parties),
      'email_code',
      {},
    );

    expect(session.canSign).toBe(true);
    expect(session.party.status).toBe(DocumentPartyStatus.VIEWED);
    expect(session.locationSuggestion).toBe('Hamburg');
    expect(session.fields.filter((f) => f.own).map((f) => f.key)).toEqual([
      'sig_b1_issuer',
      'date_issuer',
      'loc_issuer',
    ]);
    expect(session.parties.map((p) => p.id)).toEqual(['emp', 'ext']);
    expect(f.stored('emp').status).toBe(DocumentPartyStatus.VIEWED);
    expect(f.notifications.partyViewed).toHaveBeenCalledTimes(1);
  });

  it('resolves the actionable account party and hides drafts', async () => {
    await f.invitations.startSigning('doc-1');

    await expect(f.sessions.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.EMPLOYEE)).resolves.toEqual(
      expect.objectContaining({ party: expect.objectContaining({ id: 'emp' }) }),
    );
    await expect(f.sessions.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.CUSTOMER)).rejects.toThrow(
      'Document not found',
    );
    await expect(f.sessions.resolveAccountParty('doc-1', 'someone', DocumentPartyKind.EMPLOYEE)).rejects.toThrow(
      'Document not found',
    );
    f.repository.documents[0].status = DocumentStatus.DRAFT;
    await expect(f.sessions.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.EMPLOYEE)).rejects.toThrow(
      'Document not found',
    );
  });
});
