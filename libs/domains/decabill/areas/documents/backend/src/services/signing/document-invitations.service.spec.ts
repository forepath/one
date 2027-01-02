import { DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';
import { ConflictException } from '@nestjs/common';

import { createSigningFixture } from '../../testing/signing-fixture.testing';
import { required } from '../../testing/signing-rows.testing';

describe('DocumentInvitationsService', () => {
  let f: ReturnType<typeof createSigningFixture>;

  beforeEach(() => {
    f = createSigningFixture();
  });

  it('invites the first tier only (copies never) and schedules the first reminder', async () => {
    await f.invitations.startSigning('doc-1');

    expect(f.stored('emp').status).toBe(DocumentPartyStatus.INVITED);
    expect(f.stored('ext').status).toBe(DocumentPartyStatus.PENDING);
    expect(f.stored('cc').status).toBe(DocumentPartyStatus.PENDING);
    expect(f.notifications.partyInvited).toHaveBeenCalledTimes(1);
    expect(f.notifications.partyInvited.mock.calls[0][2]).toBeUndefined();
    expect(required(f.doc().nextReminderAt).getTime()).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
  });

  it('rejects starting documents that are not in progress', async () => {
    f.repository.documents[0].status = DocumentStatus.DRAFT;

    await expect(f.invitations.startSigning('doc-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('re-invites an active party with a fresh link and leaves later tiers pending', async () => {
    f.repository.parties[0].signingOrder = 3;
    await f.invitations.startSigning('doc-1');

    const first = f.stored('ext').accessTokenHash;

    await expect(f.invitations.reinviteParty('doc-1', 'ext')).resolves.toEqual({ invited: true });
    expect(f.stored('ext').accessTokenHash).not.toBe(first);
    await expect(f.invitations.reinviteParty('doc-1', 'emp')).resolves.toEqual({ invited: false });
    expect(f.stored('emp').status).toBe(DocumentPartyStatus.PENDING);
  });

  it('invalidates access of a document and of one party', async () => {
    f.repository.parties[1].accessTokenHash = 'a'.repeat(64);
    await f.invitations.invalidatePartyAccess('ext');
    expect(f.stored('ext').accessTokenHash).toBeNull();
    await f.invitations.invalidateAccess('doc-1');
    expect(f.repository.clearAccess).toHaveBeenCalledWith('doc-1');
  });
});
