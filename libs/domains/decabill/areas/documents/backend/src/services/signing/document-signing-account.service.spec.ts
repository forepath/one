import { DocumentPartyKind, DocumentSignatureMethod } from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

import type { AccountSigner } from '../../types/document-signatures.types';

import { DocumentSigningAccountService } from './document-signing-account.service';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('DocumentSigningAccountService', () => {
  const document = { id: 'd1', number: 'DOC-1' };
  const party = { id: 'p1', email: 'ada@example.com' };
  const expiresAt = new Date('2026-12-20T10:00:00.000Z');
  const signing = { recordSignature: jest.fn(), decline: jest.fn() };
  const sessions = {
    resolveAccountParty: jest.fn(async () => ({ document, party, parties: [party] })),
    getSession: jest.fn(),
    readContent: jest.fn(async () => Buffer.from('%PDF')),
    assertCanAct: jest.fn(),
  };
  const auth = {
    accountConfirmationMode: jest.fn(async () => 'email_code'),
    accountEmail: jest.fn(async () => 'login@example.com'),
    requestCode: jest.fn(async () => ({ expiresAt })),
    confirmAccount: jest.fn(async () => ({ confirmationToken: 'token', expiresAt, method: 'email_code' })),
  };
  const paper = { signerUpload: jest.fn() };
  const service = new DocumentSigningAccountService(signing as never, sessions as never, auth as never, paper as never);
  const signer: AccountSigner = { userId: 'user-1', sid: 's1', kind: DocumentPartyKind.CUSTOMER };
  const meta = { ipAddress: null, userAgent: null };

  beforeEach(() => jest.clearAllMocks());

  it('looks up the party of the account for every step', async () => {
    await service.session('d1', signer, meta);
    await expect(service.content('d1', signer)).resolves.toMatchObject({ number: 'DOC-1' });
    await service.decline('d1', signer, { reason: 'no' } as never, meta);
    await service.paperUpload('d1', signer, undefined, {} as never, meta);

    expect(sessions.resolveAccountParty.mock.calls).toEqual(
      Array.from({ length: 4 }, () => ['d1', 'user-1', DocumentPartyKind.CUSTOMER]),
    );
    expect(sessions.getSession).toHaveBeenCalledWith(document, party, [party], 'email_code', meta);
    expect(signing.decline).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'no', requireConfirmation: false, actorUserId: 'user-1' }),
    );
    expect(paper.signerUpload).toHaveBeenCalledWith(
      expect.objectContaining({ document, party, actorUserId: 'user-1' }),
    );
  });

  it('sends codes only to accounts without a password', async () => {
    await expect(service.requestCode('d1', signer, meta)).resolves.toMatchObject({
      expiresAt: '2026-12-20T10:00:00.000Z',
    });
    expect(auth.requestCode).toHaveBeenCalledWith(document, party, 'login@example.com', meta);

    auth.accountConfirmationMode.mockResolvedValueOnce('password');
    await expect(service.requestCode('d1', signer, meta)).rejects.toBeInstanceOf(BadRequestException);
    expect(auth.requestCode).toHaveBeenCalledTimes(1);
  });

  it('confirms only while the party can act', async () => {
    await expect(service.confirm('d1', signer, {} as never, meta)).resolves.toEqual({
      confirmationToken: 'token',
      expiresAt: '2026-12-20T10:00:00.000Z',
      method: 'email_code',
    });

    sessions.assertCanAct.mockImplementationOnce(() => {
      throw new BadRequestException();
    });
    await expect(service.confirm('d1', signer, {} as never, meta)).rejects.toBeInstanceOf(BadRequestException);
    expect(auth.confirmAccount).toHaveBeenCalledTimes(1);
  });

  it('records the signature with its images', async () => {
    await service.sign('d1', signer, { confirmationToken: 'token', consent: true, signatureImage: PNG } as never, meta);

    expect(signing.recordSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        method: DocumentSignatureMethod.ELECTRONIC,
        confirmationToken: 'token',
        consent: true,
        signatureImage: Buffer.from(PNG, 'base64'),
        initialsImage: null,
        fields: null,
      }),
    );
  });
});
