import { UnauthorizedException } from '@nestjs/common';

import {
  DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS,
  DocumentEventType,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignerAuthMethod,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DocumentSignerAuthService } from './document-signer-auth.service';
import { hashSigningToken } from './document-signing.utils';

/** The value, failing the test when it is missing (instead of a non-null assertion). */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value');

  return value;
}

describe('DocumentSignerAuthService', () => {
  const document = { id: 'doc-1', number: 'DOC-2026-00001' } as DocumentEntity;
  let party: DocumentPartyEntity;
  let repository: {
    updateParty: jest.Mock;
    registerFailedCodeAttempt: jest.Mock;
    appendEvent: jest.Mock;
  };
  let notifications: { signingCode: jest.Mock };
  let users: { findByIdForTenant: jest.Mock };
  let authService: { assertStepUp: jest.Mock };
  let moduleRef: { get: jest.Mock };
  let service: DocumentSignerAuthService;
  const previousAuthMethod = process.env.AUTHENTICATION_METHOD;

  beforeEach(() => {
    process.env.AUTHENTICATION_METHOD = 'users';
    party = {
      id: 'p1',
      documentId: 'doc-1',
      kind: DocumentPartyKind.EXTERNAL,
      status: DocumentPartyStatus.INVITED,
      email: 'max@example.com',
      otpFailedAttempts: 0,
    } as DocumentPartyEntity;
    repository = {
      updateParty: jest.fn(async (_id: string, patch: Partial<DocumentPartyEntity>) => Object.assign(party, patch)),
      registerFailedCodeAttempt: jest.fn(async (_id: string, max: number) => {
        party.otpFailedAttempts += 1;

        if (party.otpFailedAttempts >= max) {
          party.otpCode = null;
        }

        return party.otpFailedAttempts;
      }),
      appendEvent: jest.fn(),
    };
    notifications = { signingCode: jest.fn() };
    users = {
      findByIdForTenant: jest.fn(async () => ({ id: 'u1', email: 'login@example.com', passwordHash: 'hash' })),
    };
    authService = { assertStepUp: jest.fn() };
    moduleRef = { get: jest.fn(() => authService) };
    service = new DocumentSignerAuthService(
      repository as never,
      notifications as never,
      users as never,
      moduleRef as never,
    );
  });

  afterAll(() => {
    process.env.AUTHENTICATION_METHOD = previousAuthMethod;
  });

  const lastCode = () => required(notifications.signingCode.mock.calls.at(-1))[2] as string;

  it('emails a 6-character code to the given address and does not resend within 30 seconds', async () => {
    const now = new Date('2026-12-19T10:00:00Z');
    const first = await service.requestCode(document, party, 'max@example.com', { ipAddress: '1.2.3.4' }, now);

    expect(first.sent).toBe(true);
    expect(first.expiresAt.getTime()).toBe(now.getTime() + 15 * 60_000);
    expect(lastCode()).toMatch(/^[A-Z0-9]{6}$/);
    expect(notifications.signingCode.mock.calls[0][1].email).toBe('max@example.com');
    expect(repository.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: DocumentEventType.CODE_SENT, details: { channel: 'email' } }),
    );
    // Codes never end up in events.
    expect(JSON.stringify(repository.appendEvent.mock.calls)).not.toContain(lastCode());

    const again = await service.requestCode(document, party, 'max@example.com', {}, new Date(now.getTime() + 10_000));

    expect(again.sent).toBe(false);
    expect(notifications.signingCode).toHaveBeenCalledTimes(1);

    await service.requestCode(document, party, 'max@example.com', {}, new Date(now.getTime() + 31_000));
    expect(notifications.signingCode).toHaveBeenCalledTimes(2);
  });

  it('verifies the code once and issues a one-time confirmation token (stored as hash)', async () => {
    await service.requestCode(document, party, party.email);

    const code = lastCode();
    const issued = await service.verifyCode(document, party, code.toLowerCase());

    expect(issued.method).toBe(DocumentSignerAuthMethod.EMAIL_CODE);
    expect(party.confirmationTokenHash).toBe(hashSigningToken(issued.confirmationToken));
    expect(party.otpCode).toBeNull();
    // The code is used up.
    await expect(service.verifyCode(document, party, code)).rejects.toThrow('Invalid or expired');

    expect(() => service.assertConfirmation(party, issued.confirmationToken)).not.toThrow();
    expect(service.consumeConfirmation(party, issued.confirmationToken)).toBe(DocumentSignerAuthMethod.EMAIL_CODE);
    expect(party.confirmationTokenHash).toBeNull();
    expect(() => service.consumeConfirmation(party, issued.confirmationToken)).toThrow('confirmation is invalid');
  });

  it('limits wrong codes and discards the code at the limit', async () => {
    await service.requestCode(document, party, party.email);

    const code = lastCode();

    for (let attempt = 1; attempt < DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS; attempt++) {
      await expect(service.verifyCode(document, party, '000000')).rejects.toThrow('Invalid or expired');
    }

    await expect(service.verifyCode(document, party, '000000')).rejects.toThrow('Too many invalid');
    await expect(service.verifyCode(document, party, code)).rejects.toThrow('Too many invalid');
    expect(repository.appendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: DocumentEventType.CODE_FAILED }),
    );

    // A new code resets the counter.
    await service.requestCode(document, party, party.email, {}, new Date(Date.now() + 60_000));
    await expect(service.verifyCode(document, party, lastCode())).resolves.toEqual(
      expect.objectContaining({ method: DocumentSignerAuthMethod.EMAIL_CODE }),
    );
  });

  it('rejects expired codes and expired confirmations', async () => {
    const now = new Date('2026-12-19T10:00:00Z');

    await service.requestCode(document, party, party.email, {}, now);
    await expect(
      service.verifyCode(document, party, lastCode(), {}, new Date(now.getTime() + 16 * 60_000)),
    ).rejects.toThrow('Invalid or expired');

    await service.requestCode(document, party, party.email, {}, new Date(now.getTime() + 17 * 60_000));

    const issued = await service.verifyCode(document, party, lastCode(), {}, new Date(now.getTime() + 17 * 60_000));

    expect(() =>
      service.assertConfirmation(party, issued.confirmationToken, new Date(now.getTime() + 48 * 60_000)),
    ).toThrow('confirmation is invalid');
  });

  it('uses the identity step-up for local password accounts', async () => {
    await expect(service.accountConfirmationMode('u1')).resolves.toBe('step_up');

    const issued = await service.confirmAccount(
      document,
      party,
      { userId: 'u1', sid: 's1' },
      { currentPassword: 'secret', code: '123456', method: 'totp' },
    );

    expect(authService.assertStepUp).toHaveBeenCalledWith(
      { id: 'u1', sid: 's1' },
      expect.objectContaining({ currentPassword: 'secret', code: '123456', method: 'totp' }),
    );
    expect(issued.method).toBe(DocumentSignerAuthMethod.STEP_UP);
    expect(service.consumeConfirmation(party, issued.confirmationToken)).toBe(DocumentSignerAuthMethod.STEP_UP);
  });

  it('passes identity step-up failures through without issuing a token', async () => {
    authService.assertStepUp.mockRejectedValue(new UnauthorizedException({ code: 'STEP_UP_REQUIRED' }));

    await expect(service.confirmAccount(document, party, { userId: 'u1' }, {})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(party.confirmationTokenHash).toBeUndefined();
  });

  it('falls back to emailed codes for accounts without a local password and for OIDC / SAML', async () => {
    users.findByIdForTenant.mockResolvedValue({ id: 'u1', email: 'login@example.com', passwordHash: null });
    await expect(service.accountConfirmationMode('u1')).resolves.toBe('email_code');

    users.findByIdForTenant.mockResolvedValue({ id: 'u1', email: 'login@example.com', passwordHash: 'hash' });
    process.env.AUTHENTICATION_METHOD = 'oidc';
    await expect(service.accountConfirmationMode('u1')).resolves.toBe('email_code');
    await expect(service.accountEmail('u1', 'party@example.com')).resolves.toBe('login@example.com');

    await service.requestCode(document, party, 'login@example.com');

    const issued = await service.confirmAccount(document, party, { userId: 'u1' }, { code: lastCode() });

    expect(issued.method).toBe(DocumentSignerAuthMethod.EMAIL_CODE);
    expect(authService.assertStepUp).not.toHaveBeenCalled();
    await expect(service.confirmAccount(document, party, { userId: 'u1' }, {})).rejects.toThrow('Invalid or expired');
  });

  it('treats a missing identity AuthService (non users mode wiring) as email code', async () => {
    moduleRef.get.mockImplementation(() => {
      throw new Error('not found');
    });
    service = new DocumentSignerAuthService(
      repository as never,
      notifications as never,
      users as never,
      moduleRef as never,
    );

    await expect(service.accountConfirmationMode('u1')).resolves.toBe('email_code');
  });
});
