/**
 * Authentication state types for the identity domain.
 */

import type { SecondFactorChallenge } from '../../services/second-factor';

export type AuthenticationType = 'api-key' | 'mtls' | 'users' | 'oidc' | 'saml';

/**
 * Console roles. Managers use the administration UI like admins, except tenant / system settings, identity apps
 * and the accounts of other managers and admins (the API enforces this; the UI only hides what is not allowed).
 */
export type UserRole = 'user' | 'manager' | 'admin';

/** Highest console role among JWT / API role values (admin > manager > user). */
export function resolveUserRole(roles: readonly unknown[] | null | undefined): UserRole {
  if (!Array.isArray(roles)) {
    return 'user';
  }

  if (roles.includes('admin')) {
    return 'admin';
  }

  if (roles.includes('manager')) {
    return 'manager';
  }

  return 'user';
}

/** Whether `actorRole` may manage (edit, lock, delete, …) an account with `targetRole`. */
export function canManageUserAccount(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined,
): boolean {
  if (actorRole === 'admin') {
    return true;
  }

  return actorRole === 'manager' && targetRole === 'user';
}

export interface UserInfo {
  id: string;
  email: string;
  role: UserRole;
}

/** Session fields of responses that start or rotate the console session (see `AppSessionTokenResponse`). */
export interface SessionTokenResponse {
  access_token: string;
  /** Access-token lifetime in seconds. */
  expires_in?: number;
  /** CSRF token for cookie-authenticated requests (refresh, logout). */
  csrf_token?: string;
  /** Only with the body transport (desktop consoles). */
  refresh_token?: string;
}

export interface LoginResponse extends SessionTokenResponse {
  user: UserInfo;
}

export interface RegisterResponse {
  user: UserInfo;
  message: string;
  /** True when the account is already confirmed (e.g. first user bootstrap). */
  emailConfirmed: boolean;
}

/**
 * Second factors: email OTP, authenticator app (TOTP), WebAuthn (security key, Windows Hello, passkey) and single-use
 * backup codes (offered last).
 */
export type Login2faMethod = 'email' | 'totp' | 'webauthn' | 'backup_code';

export interface TwoFactorStatus {
  forceEnabled: boolean;
  emailEnabled: boolean;
  totpEnabled: boolean;
  /** At least one security key / passkey is registered. */
  webauthnEnabled?: boolean;
  /** The server is configured for WebAuthn. */
  webauthnAvailable?: boolean;
  webauthnCredentialCount?: number;
  /** Unused backup codes. */
  backupCodesRemaining?: number;
  /** When the current backup codes were created (null: never). */
  backupCodesGeneratedAt?: string | null;
  /** Enforced 2FA and no backup codes yet: offer them once right after sign-in. */
  backupCodesSetupRequired?: boolean;
  /** Every second factor the user can answer with, preferred first. */
  methods?: Login2faMethod[];
  method: Login2faMethod | null;
}

/** Freshly created backup codes (`XXXXX-XXXXX`): shown once, never retrievable again. */
export interface BackupCodesResult {
  codes: string[];
  generatedAt: string;
  remaining: number;
}

/** A registered security key / passkey (`GET /auth/2fa/webauthn/credentials`). */
export interface WebAuthnCredential {
  id: string;
  name: string;
  /** `multiDevice`: a synced passkey; `singleDevice`: bound to one authenticator. */
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface TotpSetup {
  secret: string;
  otpauthUrl: string;
}

export interface UserResponseDto {
  id: string;
  email: string;
  role: UserRole;
  emailConfirmedAt?: string | null;
  lockedAt?: string | null;
  totpEnabled?: boolean;
  email2faEnabled?: boolean;
  webauthnEnabled?: boolean;
  webauthnCredentialCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserDto {
  email: string;
  password: string;
  role?: UserRole;
  /** Create the account with its email already confirmed (no confirmation email). Default false. */
  emailConfirmed?: boolean;
  /** Email a confirmation code to an unconfirmed account. Default true. */
  sendConfirmationEmail?: boolean;
}

export interface UpdateUserDto {
  email?: string;
  password?: string;
  role?: UserRole;
  /** Only when the email changes: keep the new address confirmed. Default false. */
  emailConfirmed?: boolean;
  /** Only when the email changes to an unconfirmed address: email a code. Default true. */
  sendConfirmationEmail?: boolean;
}

export interface ListUsersParams {
  limit?: number;
  offset?: number;
}

export interface AuthenticationState {
  isAuthenticated: boolean;
  authenticationType: AuthenticationType | null;
  user: UserInfo | null;
  loading: boolean;
  error: string | null;
  successMessage: string | null;
  // Users auth sub-states
  registering: boolean;
  confirmingEmail: boolean;
  requestingPasswordReset: boolean;
  resettingPassword: boolean;
  changingPassword: boolean;
  // Admin users management
  users: UserResponseDto[];
  usersLoading: boolean;
  /** Load failure of the users list. */
  usersError: string | null;
  /** Failure of the last admin user mutation (create, update, delete, lock, unlock, confirm, 2FA / passkey removal). */
  usersMutationError: string | null;
  creatingUser: boolean;
  updatingUser: boolean;
  deletingUser: boolean;
  lockingUser: boolean;
  unlockingUser: boolean;
  confirmingUserEmail: boolean;
  // Login 2FA self-service
  twoFactorStatus: TwoFactorStatus | null;
  twoFactorLoading: boolean;
  twoFactorError: string | null;
  twoFactorSuccessMessage: string | null;
  totpSetup: TotpSetup | null;
  /** Own security keys / passkeys (security settings). */
  webauthnCredentials: WebAuthnCredential[];
  /** Second factor the last security key add / remove asked for (step-up), cleared on success. */
  webauthnChallenge: SecondFactorChallenge | null;
}
