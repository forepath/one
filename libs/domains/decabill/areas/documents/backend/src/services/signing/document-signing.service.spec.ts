import { createHash } from 'crypto';

import {
  DocumentEventType,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '@decabill/documents-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { createSigningFixture } from '../../testing/signing-fixture.testing';
import { CONTENT_SHA, clone, makePng, required } from '../../testing/signing-rows.testing';
import { computeSignedHash, hashSigningToken } from '../../utils/document-signing.utils';

describe('DocumentSigningService', () => {
  let f: ReturnType<typeof createSigningFixture>;

  beforeEach(() => {
    f = createSigningFixture();
  });

  it('signs with evidence and a verifiable detached signature, fills fields and invites the next tier', async () => {
    await f.invitations.startSigning('doc-1');

    const result = await f.signAs('emp');

    expect(result).toEqual(
      expect.objectContaining({ partyStatus: DocumentPartyStatus.SIGNED, documentStatus: DocumentStatus.IN_PROGRESS }),
    );

    const evidence = f.repository.signatures[0];

    expect(evidence).toEqual(
      expect.objectContaining({
        partyId: 'emp',
        contentSha256: CONTENT_SHA,
        authMethod: DocumentSignerAuthMethod.EMAIL_CODE,
        method: DocumentSignatureMethod.ELECTRONIC,
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
        timeZone: 'Europe/Berlin',
        location: 'Munich',
        signerName: 'Erika Employee',
        signatureImageStoredFileId: 'sf:default/DOC-2026-00001/emp-signature.png',
      }),
    );
    expect(evidence.consentText).toContain('electronically');
    expect(evidence.consentVersion).toHaveLength(16);

    // The signer key (owned by the account) signed the evidence hash.
    expect(evidence).toMatchObject({
      signingKeyId: 'key:user:u-emp',
      certificateSerial: '01',
      keyFingerprint: 'sha256:u-emp',
      detachedSignature: `key:user:u-emp/${evidence.signedHash}`,
    });
    expect(f.signing.getSignerKey).toHaveBeenCalledWith('default', 'user', 'u-emp', {
      commonName: 'Erika Employee',
      email: 'erika@example.com',
      organization: undefined,
    });

    const fields = f.repository.fields.filter((f) => f.roleKey === 'issuer');
    const recomputed = computeSignedHash({
      documentId: 'doc-1',
      partyId: 'emp',
      contentSha256: CONTENT_SHA,
      method: DocumentSignatureMethod.ELECTRONIC,
      fields: { sig_b1_issuer: 'signed', date_issuer: required(fields[1].value), loc_issuer: 'Munich' },
      signatureImageSha256: createHash('sha256').update(makePng(400, 120)).digest('hex'),
      signedAt: evidence.signedAt,
    });

    expect(recomputed).toBe(evidence.signedHash);

    // Date auto-filled with the signing date (document language), location from the request.
    expect(fields[1].value).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(fields[2].value).toBe('Munich');
    expect(fields[0].filledAt).toBeInstanceOf(Date);

    // Next tier: the external party gets a hashed link token and an invitation with the link.
    expect(f.stored('ext').status).toBe(DocumentPartyStatus.INVITED);
    expect(f.stored('ext').accessTokenHash).toMatch(/^[0-9a-f]{64}$/);

    const link = required(f.notifications.partyInvited.mock.calls.at(-1))[2] as string;
    const token = link.split('/sign/')[1];

    expect(hashSigningToken(token)).toBe(f.stored('ext').accessTokenHash);
    expect(f.notifications.partySigned).toHaveBeenCalledTimes(1);
    expect(f.completion.complete).not.toHaveBeenCalled();
  });

  it('completes after the last signer (status COMPLETING) with the external signer identity key', async () => {
    await f.invitations.startSigning('doc-1');
    await f.signAs('emp');

    const result = await f.signAs('ext', { fields: { agree_client: true, note_client: ' ok ' } });

    expect(result.documentStatus).toBe(DocumentStatus.COMPLETING);
    expect(f.doc().nextReminderAt).toBeNull();
    expect(f.completion.complete).toHaveBeenCalledWith('doc-1');
    expect(f.externalSigners.getOrCreate).toHaveBeenCalledWith(' Max@Example.com ', 'Max Extern');
    expect(f.stored('ext').externalSignerId).toBe('ext-1');

    expect(f.repository.signatures[1].signingKeyId).toBe('key:external_signer:ext-1');
    expect(required(f.repository.fields.find((f) => f.fieldKey === 'agree_client')).value).toBe('true');
    expect(required(f.repository.fields.find((f) => f.fieldKey === 'note_client')).value).toBe('ok');
  });

  it('keeps the document COMPLETING when completion fails (retried by the job)', async () => {
    f.repository.parties = f.repository.parties.filter((p) => p.id === 'emp');
    f.completion.complete.mockRejectedValue(new Error('render failed'));
    await f.invitations.startSigning('doc-1');

    await expect(f.signAs('emp')).resolves.toEqual(
      expect.objectContaining({ documentStatus: DocumentStatus.COMPLETING }),
    );
    expect(f.doc().status).toBe(DocumentStatus.COMPLETING);
  });

  it('signs a party only once and uses every confirmation token once', async () => {
    await f.invitations.startSigning('doc-1');

    const input = {
      method: DocumentSignatureMethod.ELECTRONIC,
      signatureImage: makePng(10, 10),
      location: 'Berlin',
      timeZone: 'UTC',
      consent: true,
      meta: {},
    };
    const token = await f.confirm('emp');
    const partyCopy = clone(f.stored('emp'));
    // Two concurrent submissions with the same confirmation: exactly one signature.
    const results = await Promise.allSettled([
      f.service.recordSignature({
        ...input,
        confirmationToken: token,
        document: clone(f.doc()),
        party: clone(partyCopy),
      }),
      f.service.recordSignature({
        ...input,
        confirmationToken: token,
        document: clone(f.doc()),
        party: clone(partyCopy),
      }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
    expect(f.repository.signatures).toHaveLength(1);
    expect(f.stored('emp').confirmationTokenHash).toBeNull();

    // Later attempts (fresh copies) are refused as well.
    await expect(
      f.service.recordSignature({
        ...input,
        confirmationToken: token,
        document: clone(f.doc()),
        party: clone(f.stored('emp')),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.repository.signatures).toHaveLength(1);
  });

  it('rejects missing or wrong confirmations, missing consent and pending tiers', async () => {
    await f.invitations.startSigning('doc-1');

    const base = {
      document: clone(f.doc()),
      method: DocumentSignatureMethod.ELECTRONIC,
      signatureImage: makePng(10, 10),
      timeZone: 'UTC',
      consent: true,
      meta: {},
    };

    await expect(
      f.service.recordSignature({ ...base, party: clone(f.stored('emp')), confirmationToken: 'x'.repeat(43) }),
    ).rejects.toThrow('confirmation is invalid');

    const token = await f.confirm('emp');

    await expect(
      f.service.recordSignature({ ...base, party: clone(f.stored('emp')), confirmationToken: token, consent: false }),
    ).rejects.toThrow('consent');
    await expect(
      f.service.recordSignature({
        ...base,
        party: clone(f.stored('emp')),
        confirmationToken: token,
        timeZone: 'Nowhere/City',
      }),
    ).rejects.toThrow('timeZone');
    // Tier 2 is not active yet.
    await expect(
      f.service.recordSignature({ ...base, party: clone(f.stored('ext')), confirmationToken: token }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.repository.signatures).toHaveLength(0);
  });

  it('validates field values (unknown keys, required signature image and checkbox, text length)', async () => {
    await f.invitations.startSigning('doc-1');
    await f.signAs('emp');

    await expect(f.signAs('ext', { fields: { agree_client: true, sig_b1_issuer: 'x' } })).rejects.toThrow(
      'Unknown field',
    );
    await expect(f.signAs('ext', { fields: { agree_client: false } })).rejects.toThrow('must be checked');
    await expect(f.signAs('ext', { fields: { agree_client: true }, signatureImage: null })).rejects.toThrow(
      'signatureImage is required',
    );
    await expect(f.signAs('ext', { fields: { agree_client: true, note_client: 'x'.repeat(501) } })).rejects.toThrow(
      'must not exceed 500',
    );
    await expect(f.signAs('ext', { fields: { agree_client: 'yes' } })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to sign when the archived content no longer matches its hash', async () => {
    await f.invitations.startSigning('doc-1');
    f.fileStorage.readFile.mockResolvedValue(Buffer.from('tampered'));

    await expect(f.signAs('emp')).rejects.toThrow('content changed');
    expect(f.repository.signatures).toHaveLength(0);
  });

  it('rejects voided, declined and expired documents', async () => {
    await f.invitations.startSigning('doc-1');

    for (const status of [DocumentStatus.VOIDED, DocumentStatus.DECLINED, DocumentStatus.EXPIRED]) {
      const token = await f.confirm('emp');

      f.repository.documents[0].status = status;
      await expect(
        f.service.recordSignature({
          document: clone(f.doc()),
          party: clone(f.stored('emp')),
          method: DocumentSignatureMethod.ELECTRONIC,
          confirmationToken: token,
          signatureImage: makePng(10, 10),
          timeZone: 'UTC',
          consent: true,
          meta: {},
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      f.repository.documents[0].status = DocumentStatus.IN_PROGRESS;
    }
  });

  it('records a paper signature uploaded by an employee (no signer confirmation, uploader recorded)', async () => {
    await f.invitations.startSigning('doc-1');

    const result = await f.service.recordSignature({
      document: clone(f.doc()),
      party: clone(f.stored('emp')),
      method: DocumentSignatureMethod.PAPER,
      employeeUploadUserId: 'u-admin',
      signatureImage: makePng(300, 100),
      paperScan: { buffer: Buffer.from('%PDF-1.4 scan'), type: 'application/pdf' },
      location: 'Berlin',
      timeZone: 'Europe/Berlin',
      consent: false,
      meta: {},
    });

    expect(result.partyStatus).toBe(DocumentPartyStatus.SIGNED);
    expect(f.repository.signatures[0]).toEqual(
      expect.objectContaining({
        method: DocumentSignatureMethod.PAPER,
        authMethod: DocumentSignerAuthMethod.EMPLOYEE_UPLOAD,
        uploadedByUserId: 'u-admin',
        paperScanStorageKey: 'default/DOC-2026-00001/emp-paper.pdf',
      }),
    );
    expect(f.repository.signatures[0].consentText).toContain('employee');
    expect(f.repository.events.map((e) => e.type)).toEqual(
      expect.arrayContaining([DocumentEventType.PAPER_UPLOADED, DocumentEventType.SIGNED]),
    );
    expect(f.fileStorage.writeFile).toHaveBeenCalledWith(
      'documentPaperScans',
      'default/DOC-2026-00001/emp-paper.pdf',
      expect.any(Buffer),
    );
  });

  it('requires the scan and the cropped signature for paper signatures', async () => {
    await f.invitations.startSigning('doc-1');

    await expect(
      f.service.recordSignature({
        document: clone(f.doc()),
        party: clone(f.stored('emp')),
        method: DocumentSignatureMethod.PAPER,
        employeeUploadUserId: 'u-admin',
        signatureImage: makePng(300, 100),
        location: 'Berlin',
        timeZone: 'UTC',
        consent: false,
        meta: {},
      }),
    ).rejects.toThrow('scan is required');
  });

  it('declines: terminal for the document, every access revoked', async () => {
    await f.invitations.startSigning('doc-1');
    await f.signAs('emp');

    const token = await f.confirm('ext');

    await expect(
      f.service.decline({
        document: clone(f.doc()),
        party: clone(f.stored('ext')),
        reason: 'Wrong terms',
        requireConfirmation: true,
        confirmationToken: null,
        meta: {},
      }),
    ).rejects.toThrow('confirmation is invalid');

    const result = await f.service.decline({
      document: clone(f.doc()),
      party: clone(f.stored('ext')),
      reason: ' Wrong terms ',
      requireConfirmation: true,
      confirmationToken: token,
      meta: {},
    });

    expect(result.documentStatus).toBe(DocumentStatus.DECLINED);
    expect(f.stored('ext')).toEqual(
      expect.objectContaining({
        status: DocumentPartyStatus.DECLINED,
        declineReason: 'Wrong terms',
        accessTokenHash: null,
      }),
    );
    expect(f.doc().declinedAt).toBeInstanceOf(Date);
    expect(f.repository.parties.every((p) => !p.accessTokenHash && !p.confirmationTokenHash)).toBe(true);
    expect(f.notifications.partyDeclined).toHaveBeenCalledTimes(1);
  });
});
