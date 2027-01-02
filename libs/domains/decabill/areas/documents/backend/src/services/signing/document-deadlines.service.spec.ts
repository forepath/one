import { DocumentStatus } from '@decabill/documents-api';

import { createSigningFixture } from '../../testing/signing-fixture.testing';
import { required } from '../../testing/signing-rows.testing';

describe('DocumentDeadlinesService', () => {
  let f: ReturnType<typeof createSigningFixture>;

  beforeEach(() => {
    f = createSigningFixture();
  });

  it('reminds the invited signers of the active tier with fresh links and reschedules', async () => {
    f.repository.parties[0].signingOrder = 3;
    await f.invitations.startSigning('doc-1');
    f.repository.documents[0].nextReminderAt = new Date(Date.now() - 1000);

    const before = f.stored('ext').accessTokenHash;

    await expect(f.deadlines.remind('doc-1')).resolves.toBe(1);
    expect(f.notifications.partyReminded).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'doc-1' }),
      expect.objectContaining({ id: 'ext' }),
      expect.stringContaining('/sign/'),
    );
    expect(f.stored('ext').accessTokenHash).not.toBe(before);
    expect(f.stored('ext').lastRemindedAt).toBeInstanceOf(Date);
    expect(required(f.doc().nextReminderAt).getTime()).toBeGreaterThan(Date.now() + 4.9 * 86_400_000);
    // Not due anymore.
    await expect(f.deadlines.remind('doc-1')).resolves.toBe(0);
  });

  it('expires documents past their expiry and revokes access', async () => {
    await f.invitations.startSigning('doc-1');
    await f.signAs('emp');

    await expect(f.deadlines.expire('doc-1')).resolves.toBe(false);
    f.repository.documents[0].expiresAt = new Date(Date.now() - 1000);
    await expect(f.deadlines.expire('doc-1')).resolves.toBe(true);
    expect(f.doc().status).toBe(DocumentStatus.EXPIRED);
    expect(f.stored('ext').accessTokenHash).toBeNull();
    expect(f.notifications.expired).toHaveBeenCalledTimes(1);
    await expect(f.deadlines.expire('doc-1')).resolves.toBe(false);
  });
});
