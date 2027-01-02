import type { DocumentPartyEntity } from '../entities/document-party.entity';

/** Access columns of a party (link token, emailed code, confirmation); cleared to revoke every way in. */
export const CLEARED_PARTY_ACCESS: Readonly<Partial<DocumentPartyEntity>> = {
  accessTokenHash: null,
  accessTokenExpiresAt: null,
  otpCode: null,
  otpExpiresAt: null,
  otpFailedAttempts: 0,
  confirmationTokenHash: null,
  confirmationExpiresAt: null,
  confirmationMethod: null,
};
