import type { WebAuthnAssertion } from '@forepath/identity/frontend';
import { createAction, props } from '@ngrx/store';

import type { SecondFactorChallenge, SecondFactorProof } from '../../services/second-factor';

import type {
  AuthenticationType,
  CreateUserDto,
  Login2faMethod,
  TotpSetup,
  TwoFactorStatus,
  UpdateUserDto,
  UserResponseDto,
  WebAuthnCredential,
} from './authentication.types';

/**
 * Unified login action - works for every authentication type
 * For API key: pass the apiKey in the payload
 * For mtls: pass the selected certificate file (and the private key file when separate). Files, not their text, are
 *   dispatched so key material never appears in action logs / devtools.
 * For OIDC / SAML: payload ignored; redirects to the identity provider (the post-login return URL is honored)
 * For users: pass email and password (optional code for login 2FA)
 */
export const login = createAction(
  '[Authentication] Login',
  props<{
    apiKey?: string;
    email?: string;
    password?: string;
    code?: string;
    /** Which offered second factor `code` / `webauthn` answers. */
    method?: Login2faMethod;
    /** WebAuthn assertion answering a login 2FA challenge. */
    webauthn?: WebAuthnAssertion;
    certificate?: Blob;
    privateKey?: Blob;
  }>(),
);

export const loginSuccess = createAction(
  '[Authentication] Login Success',
  props<{
    authenticationType: AuthenticationType;
    user?: { id: string; email: string; role: string };
  }>(),
);

export const loginFailure = createAction(
  '[Authentication] Login Failure',
  props<{
    error: string;
    confirmEmail?: string;
    login2fa?: { email: string; method: Login2faMethod; methods?: Login2faMethod[] };
  }>(),
);

export const clearError = createAction('[Authentication] Clear Error');

/**
 * Unified logout action - works for all authentication types
 */
export const logout = createAction('[Authentication] Logout', props<{ invalidateAllSessions?: boolean }>());

export const logoutSuccess = createAction('[Authentication] Logout Success');

export const logoutFailure = createAction('[Authentication] Logout Failure', props<{ error: string }>());

/**
 * Check authentication status
 */
export const checkAuthentication = createAction('[Authentication] Check Authentication');

export const checkAuthenticationSuccess = createAction(
  '[Authentication] Check Authentication Success',
  props<{
    isAuthenticated: boolean;
    authenticationType?: AuthenticationType;
    user?: { id: string; email: string; role: string };
  }>(),
);

export const checkAuthenticationFailure = createAction(
  '[Authentication] Check Authentication Failure',
  props<{ error: string }>(),
);

// --- Users auth (non-admin) ---

export const register = createAction('[Authentication] Register', props<{ email: string; password: string }>());

export const registerSuccess = createAction(
  '[Authentication] Register Success',
  props<{ user: { id: string; email: string; role: string }; message: string; emailConfirmed: boolean }>(),
);

export const registerFailure = createAction('[Authentication] Register Failure', props<{ error: string }>());

export const confirmEmail = createAction('[Authentication] Confirm Email', props<{ email: string; code: string }>());

export const confirmEmailSuccess = createAction('[Authentication] Confirm Email Success');

export const confirmEmailFailure = createAction('[Authentication] Confirm Email Failure', props<{ error: string }>());

export const requestPasswordReset = createAction('[Authentication] Request Password Reset', props<{ email: string }>());

export const requestPasswordResetSuccess = createAction(
  '[Authentication] Request Password Reset Success',
  props<{ email: string }>(),
);

export const requestPasswordResetFailure = createAction(
  '[Authentication] Request Password Reset Failure',
  props<{ error: string }>(),
);

export const resetPassword = createAction(
  '[Authentication] Reset Password',
  props<{ email: string; code: string; newPassword: string }>(),
);

export const resetPasswordSuccess = createAction('[Authentication] Reset Password Success');

export const resetPasswordFailure = createAction('[Authentication] Reset Password Failure', props<{ error: string }>());

export const changePassword = createAction(
  '[Authentication] Change Password',
  props<{ currentPassword: string; newPassword: string; newPasswordConfirmation: string }>(),
);

export const changePasswordSuccess = createAction(
  '[Authentication] Change Password Success',
  props<{ message: string }>(),
);

export const changePasswordFailure = createAction(
  '[Authentication] Change Password Failure',
  props<{ error: string }>(),
);

export const clearSuccessMessage = createAction('[Authentication] Clear Success Message');

// --- Login 2FA self-service ---

export const loadTwoFactorStatus = createAction('[Authentication] Load Two Factor Status');

export const loadTwoFactorStatusSuccess = createAction(
  '[Authentication] Load Two Factor Status Success',
  props<{ status: TwoFactorStatus }>(),
);

export const loadTwoFactorStatusFailure = createAction(
  '[Authentication] Load Two Factor Status Failure',
  props<{ error: string }>(),
);

export const enableEmail2fa = createAction('[Authentication] Enable Email 2FA', props<{ code?: string }>());

export const enableEmail2faSuccess = createAction(
  '[Authentication] Enable Email 2FA Success',
  props<{ message: string; pending?: boolean }>(),
);

export const enableEmail2faFailure = createAction(
  '[Authentication] Enable Email 2FA Failure',
  props<{ error: string }>(),
);

export const disableEmail2fa = createAction('[Authentication] Disable Email 2FA', props<{ currentPassword: string }>());

export const disableEmail2faSuccess = createAction(
  '[Authentication] Disable Email 2FA Success',
  props<{ message: string }>(),
);

export const disableEmail2faFailure = createAction(
  '[Authentication] Disable Email 2FA Failure',
  props<{ error: string }>(),
);

export const setupTotp = createAction('[Authentication] Setup TOTP', props<{ currentPassword: string }>());

export const setupTotpSuccess = createAction('[Authentication] Setup TOTP Success', props<{ setup: TotpSetup }>());

export const setupTotpFailure = createAction('[Authentication] Setup TOTP Failure', props<{ error: string }>());

export const confirmTotp = createAction('[Authentication] Confirm TOTP', props<{ code: string }>());

export const confirmTotpSuccess = createAction('[Authentication] Confirm TOTP Success', props<{ message: string }>());

export const confirmTotpFailure = createAction('[Authentication] Confirm TOTP Failure', props<{ error: string }>());

export const disableTotp = createAction(
  '[Authentication] Disable TOTP',
  props<{ code: string; currentPassword: string }>(),
);

export const disableTotpSuccess = createAction('[Authentication] Disable TOTP Success', props<{ message: string }>());

export const disableTotpFailure = createAction('[Authentication] Disable TOTP Failure', props<{ error: string }>());

export const clearTwoFactorMessages = createAction('[Authentication] Clear Two Factor Messages');

/** Leave a started authenticator setup (the provisional secret is replaced by the next setup). */
export const cancelTotpSetup = createAction('[Authentication] Cancel TOTP Setup');

export const adminClearTotp = createAction('[Authentication] Admin Clear TOTP', props<{ userId: string }>());

export const adminClearTotpSuccess = createAction(
  '[Authentication] Admin Clear TOTP Success',
  props<{ message: string; userId: string }>(),
);

export const adminClearTotpFailure = createAction(
  '[Authentication] Admin Clear TOTP Failure',
  props<{ error: string }>(),
);

// --- Security keys / passkeys (WebAuthn) ---

export const loadWebAuthnCredentials = createAction('[Authentication] Load WebAuthn Credentials');

export const loadWebAuthnCredentialsSuccess = createAction(
  '[Authentication] Load WebAuthn Credentials Success',
  props<{ credentials: WebAuthnCredential[] }>(),
);

export const loadWebAuthnCredentialsFailure = createAction(
  '[Authentication] Load WebAuthn Credentials Failure',
  props<{ error: string }>(),
);

/** Password (+ current second factor when strong) -> browser prompt -> stored credential. */
export const addWebAuthnCredential = createAction(
  '[Authentication] Add WebAuthn Credential',
  props<{ currentPassword: string; name: string; proof?: SecondFactorProof }>(),
);

export const addWebAuthnCredentialSuccess = createAction(
  '[Authentication] Add WebAuthn Credential Success',
  props<{ message: string; credential: WebAuthnCredential }>(),
);

export const addWebAuthnCredentialFailure = createAction(
  '[Authentication] Add WebAuthn Credential Failure',
  props<{ error: string; challenge: SecondFactorChallenge | null }>(),
);

export const renameWebAuthnCredential = createAction(
  '[Authentication] Rename WebAuthn Credential',
  props<{ id: string; name: string }>(),
);

export const renameWebAuthnCredentialSuccess = createAction(
  '[Authentication] Rename WebAuthn Credential Success',
  props<{ credential: WebAuthnCredential }>(),
);

export const renameWebAuthnCredentialFailure = createAction(
  '[Authentication] Rename WebAuthn Credential Failure',
  props<{ error: string }>(),
);

export const removeWebAuthnCredential = createAction(
  '[Authentication] Remove WebAuthn Credential',
  props<{ id: string; currentPassword: string; proof?: SecondFactorProof }>(),
);

export const removeWebAuthnCredentialSuccess = createAction(
  '[Authentication] Remove WebAuthn Credential Success',
  props<{ message: string; id: string }>(),
);

export const removeWebAuthnCredentialFailure = createAction(
  '[Authentication] Remove WebAuthn Credential Failure',
  props<{ error: string; challenge: SecondFactorChallenge | null }>(),
);

export const clearWebAuthnChallenge = createAction('[Authentication] Clear WebAuthn Challenge');

export const adminClearWebAuthn = createAction('[Authentication] Admin Clear WebAuthn', props<{ userId: string }>());

export const adminClearWebAuthnSuccess = createAction(
  '[Authentication] Admin Clear WebAuthn Success',
  props<{ message: string; userId: string }>(),
);

export const adminClearWebAuthnFailure = createAction(
  '[Authentication] Admin Clear WebAuthn Failure',
  props<{ error: string }>(),
);

// --- Admin users management ---

export const loadUsers = createAction('[Admin] Load Users', props<{ limit?: number; offset?: number }>());

export const loadUsersSuccess = createAction('[Admin] Load Users Success', props<{ users: UserResponseDto[] }>());

export const loadUsersFailure = createAction('[Admin] Load Users Failure', props<{ error: string }>());

export const loadUsersBatch = createAction(
  '[Admin] Load Users Batch',
  props<{ offset: number; accumulatedUsers: UserResponseDto[] }>(),
);

export const createUser = createAction('[Admin] Create User', props<{ user: CreateUserDto }>());

export const createUserSuccess = createAction('[Admin] Create User Success', props<{ user: UserResponseDto }>());

export const createUserFailure = createAction('[Admin] Create User Failure', props<{ error: string }>());

export const updateUser = createAction('[Admin] Update User', props<{ id: string; user: UpdateUserDto }>());

export const updateUserSuccess = createAction('[Admin] Update User Success', props<{ user: UserResponseDto }>());

export const updateUserFailure = createAction('[Admin] Update User Failure', props<{ error: string }>());

export const deleteUser = createAction('[Admin] Delete User', props<{ id: string }>());

export const deleteUserSuccess = createAction('[Admin] Delete User Success', props<{ id: string }>());

export const deleteUserFailure = createAction('[Admin] Delete User Failure', props<{ error: string }>());

export const lockUser = createAction('[Admin] Lock User', props<{ id: string }>());

export const lockUserSuccess = createAction('[Admin] Lock User Success', props<{ user: UserResponseDto }>());

export const lockUserFailure = createAction('[Admin] Lock User Failure', props<{ error: string }>());

export const unlockUser = createAction('[Admin] Unlock User', props<{ id: string }>());

export const unlockUserSuccess = createAction('[Admin] Unlock User Success', props<{ user: UserResponseDto }>());

export const unlockUserFailure = createAction('[Admin] Unlock User Failure', props<{ error: string }>());

export const confirmUserEmail = createAction('[Admin] Confirm User Email', props<{ id: string }>());

export const confirmUserEmailSuccess = createAction(
  '[Admin] Confirm User Email Success',
  props<{ user: UserResponseDto }>(),
);

export const confirmUserEmailFailure = createAction('[Admin] Confirm User Email Failure', props<{ error: string }>());
