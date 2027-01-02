import {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentStatus,
} from '@decabill/documents-api';
import { NotFoundException } from '@nestjs/common';

import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { generateSigningToken, hashSigningToken } from '../../utils/document-signing.utils';

import { PublicDocumentSigningService } from './public-document-signing.service';

describe('PublicDocumentSigningService', () => {
  const token = generateSigningToken();
  let party: DocumentPartyEntity;
  let document: DocumentEntity;
  let repository: { findPartyByTokenHash: jest.Mock; findDocument: jest.Mock; listParties: jest.Mock };
  let signing: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let signerAuth: { requestCode: jest.Mock; verifyCode: jest.Mock };
  let paper: { signerUpload: jest.Mock };
  let service: PublicDocumentSigningService;

  beforeEach(() => {
    party = {
      id: 'p1',
      documentId: 'doc-1',
      kind: DocumentPartyKind.EXTERNAL,
      action: DocumentPartyAction.SIGN,
      status: DocumentPartyStatus.INVITED,
      signingOrder: 1,
      email: 'max@example.com',
      accessTokenHash: hashSigningToken(token),
      accessTokenExpiresAt: new Date(Date.now() + 86_400_000),
    } as DocumentPartyEntity;
    document = { id: 'doc-1', number: 'DOC-2026-00001', status: DocumentStatus.IN_PROGRESS } as DocumentEntity;
    repository = {
      findPartyByTokenHash: jest.fn(async (hash: string) => (hash === party.accessTokenHash ? party : null)),
      findDocument: jest.fn(async () => document),
      listParties: jest.fn(async () => [party]),
    };
    sessions = {
      getSession: jest.fn(async () => ({ documentId: 'doc-1' })),
      readContent: jest.fn(async () => Buffer.from('%PDF')),
      assertCanAct: jest.fn(),
    };
    signing = {
      recordSignature: jest.fn(async () => ({ partyStatus: DocumentPartyStatus.SIGNED })),
      decline: jest.fn(async () => ({ documentStatus: DocumentStatus.DECLINED })),
    };
    signerAuth = {
      requestCode: jest.fn(async () => ({ sent: true, expiresAt: new Date() })),
      verifyCode: jest.fn(async () => ({ confirmationToken: 't', expiresAt: new Date(), method: 'email_code' })),
    };
    paper = { signerUpload: jest.fn() };
    service = new PublicDocumentSigningService(
      repository as never,
      signing as never,
      sessions as never,
      signerAuth as never,
      paper as never,
    );
  });

  it('opens the session of a valid link (email code confirmation)', async () => {
    await expect(service.session(token, {})).resolves.toEqual({ documentId: 'doc-1' });
    expect(sessions.getSession).toHaveBeenCalledWith(document, party, [party], 'email_code', {});
    expect(repository.findPartyByTokenHash).toHaveBeenCalledWith(hashSigningToken(token));
  });

  it('answers every unusable link with the same 404', async () => {
    const attempts: Array<() => void> = [
      () => undefined,
      () => (party.accessTokenExpiresAt = new Date(Date.now() - 1)),
      () => (party.status = DocumentPartyStatus.REPLACED),
      () => (party.status = DocumentPartyStatus.DECLINED),
      () => (party.status = DocumentPartyStatus.PENDING),
      () => (party.kind = DocumentPartyKind.CUSTOMER),
      () => (document.status = DocumentStatus.VOIDED),
      () => (document.status = DocumentStatus.EXPIRED),
      () => (document.status = DocumentStatus.DECLINED),
      () => (document.status = DocumentStatus.DRAFT),
    ];
    const messages = new Set<string>();

    for (const [index, mutate] of attempts.entries()) {
      const snapshot = { ...party };
      const documentStatus = document.status;

      mutate();

      const probe = index === 0 ? generateSigningToken() : token;
      const error = await service.session(probe, {}).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(NotFoundException);
      messages.add((error as NotFoundException).message);
      Object.assign(party, snapshot);
      document.status = documentStatus;
    }

    for (const malformed of ['', 'abc', `${token}x`, '../../etc/passwd']) {
      const error = await service.session(malformed, {}).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(NotFoundException);
      messages.add((error as NotFoundException).message);
    }

    expect([...messages]).toEqual(['This signing link is invalid or has expired.']);
  });

  it('keeps the link readable after signing until completion', async () => {
    party.status = DocumentPartyStatus.SIGNED;
    document.status = DocumentStatus.COMPLETED;

    await expect(service.content(token)).resolves.toEqual({ number: 'DOC-2026-00001', pdf: Buffer.from('%PDF') });
  });

  it('sends codes only to the party email when the party can act', async () => {
    await service.requestCode(token, { ipAddress: '1.1.1.1' });
    expect(sessions.assertCanAct).toHaveBeenCalled();
    expect(signerAuth.requestCode).toHaveBeenCalledWith(document, party, 'max@example.com', { ipAddress: '1.1.1.1' });

    sessions.assertCanAct.mockImplementation(() => {
      throw new Error('not actionable');
    });
    await expect(service.requestCode(token, {})).rejects.toThrow('not actionable');
    expect(signerAuth.requestCode).toHaveBeenCalledTimes(1);
  });

  it('signs electronically with the decoded PNG and declines only with a confirmation', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
      Buffer.from('IHDR'),
      Buffer.from([0, 0, 0, 10, 0, 0, 0, 10, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
      Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
    ]);

    await service.sign(
      token,
      { confirmationToken: 'c'.repeat(43), signatureImage: png.toString('base64'), timeZone: 'UTC', consent: true },
      {},
    );
    expect(signing.recordSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        method: DocumentSignatureMethod.ELECTRONIC,
        signatureImage: png,
        confirmationToken: 'c'.repeat(43),
      }),
    );

    await service.decline(token, { reason: 'No' }, {});
    expect(signing.decline).toHaveBeenCalledWith(
      expect.objectContaining({ requireConfirmation: true, confirmationToken: null }),
    );
  });
});
