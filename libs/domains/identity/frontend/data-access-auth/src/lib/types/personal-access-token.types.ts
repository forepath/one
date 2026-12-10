import type { WebAuthnAssertion } from '@forepath/identity/frontend';

export interface PersonalAccessTokenScopeDto {
  scope: string;
}

export interface PersonalAccessTokenResponseDto {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  /** Present only on create. */
  token?: string;
}

export interface CreatePersonalAccessTokenDto {
  name: string;
  scopes: string[];
  expiresAt?: string;
  /** Step-up: the account password (password accounts). */
  currentPassword?: string;
  /** Step-up: the second-factor code when login 2FA is enrolled. */
  code?: string /** Step-up: which offered second factor `code` / `webauthn` answers. */;
  method?: 'email' | 'totp' | 'webauthn' | 'backup_code';
  /** Step-up: WebAuthn assertion (security key / passkey). */
  webauthn?: WebAuthnAssertion;
}

export interface UpdatePersonalAccessTokenDto {
  name: string;
  scopes: string[];
  /** Step-up when the update adds scopes (users mode): the account password. */
  currentPassword?: string;
  /** Step-up when the update adds scopes: the second-factor code when login 2FA is enrolled. */
  code?: string /** Step-up: which offered second factor `code` / `webauthn` answers. */;
  method?: 'email' | 'totp' | 'webauthn' | 'backup_code';
  /** Step-up: WebAuthn assertion (security key / passkey). */
  webauthn?: WebAuthnAssertion;
}
