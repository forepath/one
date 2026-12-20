import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import {
  appSession,
  IDENTITY_AUTH_ENVIRONMENT,
  type WebAuthnCreationOptions,
  type WebAuthnRegistration,
} from '@forepath/identity/frontend';
import { catchError, map, Observable, of } from 'rxjs';

import {
  resolveUserRole,
  type CreateUserDto,
  type LoginResponse,
  type RegisterResponse,
  type SessionTokenResponse,
  type TotpSetup,
  type TwoFactorStatus,
  type UpdateUserDto,
  type UserResponseDto,
  type UserRole,
  type BackupCodesResult,
  type WebAuthnCredential,
} from '../state/authentication/authentication.types';
import type {
  AppAuthorizationDecisionDto,
  AppAuthorizationDecisionResponseDto,
  AppAuthorizationInfoDto,
  AppAuthorizationRequestDto,
  IdentityAppGrantResponseDto,
  IdentityAppInputDto,
  IdentityAppResponseDto,
} from '../types/identity-app.types';
import type {
  CreatePersonalAccessTokenDto,
  PersonalAccessTokenResponseDto,
  PersonalAccessTokenScopeDto,
  UpdatePersonalAccessTokenDto,
} from '../types/personal-access-token.types';

import { secondFactorProofBody, type SecondFactorProof } from './second-factor';

/**
 * Injection token to configure the post-login redirect target.
 *
 * The value should be an array of path segments suitable for
 * `Router.navigate`, e.g. `['/clients']` or `['/dashboard']`.
 *
 * Defaults to `['/clients']` to preserve existing behavior.
 */
export const LOGIN_SUCCESS_REDIRECT_TARGET = new InjectionToken<string[]>('LoginSuccessRedirectTarget');

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly authEnvironment = inject(IDENTITY_AUTH_ENVIRONMENT);

  private get apiUrl(): string {
    return this.authEnvironment.apiUrl;
  }

  /**
   * Requests that start, rotate or end the session go out with credentials (the API sets / clears the `HttpOnly`
   * refresh cookie) or, in the desktop consoles and for a cross-site API, ask for the refresh token in the body.
   */
  private sessionOptions(includeCsrf = false): { withCredentials: boolean; headers: Record<string, string> } {
    // The transport depends on the API URL (cross-site fallback): make sure the store knows it before the first call.
    appSession.configureFromEnvironment(this.authEnvironment);

    return appSession.sessionRequestOptions({ includeCsrf });
  }

  /** Password sign-in; the second factor (code or WebAuthn assertion) answers a `LOGIN_2FA_REQUIRED`. */
  login(email: string, password: string, proof?: SecondFactorProof): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(
      `${this.apiUrl}/auth/login`,
      {
        email,
        password,
        ...secondFactorProofBody(proof),
      },
      this.sessionOptions(),
    );
  }

  getTwoFactorStatus(): Observable<TwoFactorStatus> {
    return this.http.get<TwoFactorStatus>(`${this.apiUrl}/auth/2fa`);
  }

  enableEmail2fa(code?: string): Observable<{ message: string; pending?: boolean }> {
    return this.http.post<{ message: string; pending?: boolean }>(`${this.apiUrl}/auth/2fa/email/enable`, {
      ...(code !== undefined && code !== '' ? { code } : {}),
    });
  }

  disableEmail2fa(currentPassword: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/auth/2fa/email`, {
      body: { currentPassword },
    });
  }

  setupTotp(currentPassword: string): Observable<TotpSetup> {
    return this.http.post<TotpSetup>(`${this.apiUrl}/auth/2fa/totp/setup`, { currentPassword });
  }

  confirmTotp(code: string): Observable<SessionTokenResponse & { message: string }> {
    return this.http.post<SessionTokenResponse & { message: string }>(
      `${this.apiUrl}/auth/2fa/totp/confirm`,
      { code },
      this.sessionOptions(),
    );
  }

  /** Step-up: needs the current TOTP code and the account password. */
  disableTotp(code: string, currentPassword: string): Observable<SessionTokenResponse & { message: string }> {
    return this.http.delete<SessionTokenResponse & { message: string }>(`${this.apiUrl}/auth/2fa/totp`, {
      body: { code, currentPassword },
      ...this.sessionOptions(),
    });
  }

  adminClearUserTotp(userId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/users/${userId}/2fa/totp`);
  }

  /**
   * Creates (or rotates) the backup codes. Right after sign-in the first batch needs no proof; otherwise the current
   * password and a second factor (`STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED` ask for them). The codes are returned
   * once: callers keep them in component state only (never NgRx / storage).
   */
  generateBackupCodes(currentPassword?: string, proof?: SecondFactorProof): Observable<BackupCodesResult> {
    return this.http.post<BackupCodesResult>(`${this.apiUrl}/auth/2fa/backup-codes`, {
      ...(currentPassword ? { currentPassword } : {}),
      ...secondFactorProofBody(proof),
    });
  }

  listWebAuthnCredentials(): Observable<WebAuthnCredential[]> {
    return this.http.get<WebAuthnCredential[]>(`${this.apiUrl}/auth/2fa/webauthn/credentials`);
  }

  /** Creation options for a new security key / passkey: password, plus a current second factor when strong. */
  beginWebAuthnRegistration(currentPassword: string, proof?: SecondFactorProof): Observable<WebAuthnCreationOptions> {
    return this.http.post<WebAuthnCreationOptions>(`${this.apiUrl}/auth/2fa/webauthn/registration/options`, {
      currentPassword,
      ...secondFactorProofBody(proof),
    });
  }

  /** Stores the new credential; the API ends the other sessions and re-issues this one. */
  completeWebAuthnRegistration(
    name: string,
    response: WebAuthnRegistration,
  ): Observable<SessionTokenResponse & { message: string; credential: WebAuthnCredential }> {
    return this.http.post<SessionTokenResponse & { message: string; credential: WebAuthnCredential }>(
      `${this.apiUrl}/auth/2fa/webauthn/registration`,
      { name, response },
      this.sessionOptions(),
    );
  }

  renameWebAuthnCredential(id: string, name: string): Observable<WebAuthnCredential> {
    return this.http.patch<WebAuthnCredential>(
      `${this.apiUrl}/auth/2fa/webauthn/credentials/${encodeURIComponent(id)}`,
      { name },
    );
  }

  /** Step-up: needs the account password and a current second factor. */
  removeWebAuthnCredential(
    id: string,
    currentPassword: string,
    proof?: SecondFactorProof,
  ): Observable<SessionTokenResponse & { message: string }> {
    return this.http.delete<SessionTokenResponse & { message: string }>(
      `${this.apiUrl}/auth/2fa/webauthn/credentials/${encodeURIComponent(id)}`,
      {
        body: { currentPassword, ...secondFactorProofBody(proof) },
        ...this.sessionOptions(),
      },
    );
  }

  adminClearUserWebAuthn(userId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/users/${userId}/2fa/webauthn`);
  }

  register(email: string, password: string): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.apiUrl}/auth/register`, { email, password });
  }

  confirmEmail(email: string, code: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/auth/confirm-email`, {
      email,
      code,
    });
  }

  requestPasswordReset(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/auth/request-password-reset`, { email });
  }

  resetPassword(email: string, code: string, newPassword: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/auth/reset-password`, {
      email,
      code,
      newPassword,
    });
  }

  changePassword(
    currentPassword: string,
    newPassword: string,
    newPasswordConfirmation: string,
  ): Observable<SessionTokenResponse & { message: string }> {
    return this.http.post<SessionTokenResponse & { message: string }>(
      `${this.apiUrl}/auth/change-password`,
      {
        currentPassword,
        newPassword,
        newPasswordConfirmation,
      },
      this.sessionOptions(),
    );
  }

  /** SAML sign-in: exchange the one-time code from `/login/saml/callback` (PKCE bound) for the console session. */
  exchangeSamlCode(code: string, codeVerifier: string): Observable<SessionTokenResponse> {
    return this.http.post<SessionTokenResponse>(
      `${this.apiUrl}/auth/saml/token`,
      { code, codeVerifier },
      this.sessionOptions(),
    );
  }

  /**
   * Console role of the signed-in user from this API's users table (OIDC sessions carry no local role claim).
   * Falls back to `user` when the API cannot tell; the API enforces roles regardless of what the UI shows.
   */
  getSessionRole(): Observable<UserRole> {
    return this.http.get<{ role?: unknown }>(`${this.apiUrl}/auth/role`).pipe(
      map((response) => resolveUserRole([response?.role])),
      catchError(() => of<UserRole>('user')),
    );
  }

  /** Revokes the session (bearer) and clears the refresh cookie (credentials + CSRF token). */
  logout(invalidateAllSessions = false): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/auth/logout`, { invalidateAllSessions }, this.sessionOptions(true));
  }

  listUsers(params?: { limit?: number; offset?: number; search?: string }): Observable<UserResponseDto[]> {
    let httpParams = new HttpParams();

    if (params?.limit !== undefined) {
      httpParams = httpParams.set('limit', params.limit.toString());
    }

    if (params?.offset !== undefined) {
      httpParams = httpParams.set('offset', params.offset.toString());
    }

    if (params?.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }

    return this.http.get<UserResponseDto[]>(`${this.apiUrl}/users`, { params: httpParams });
  }

  getUser(id: string): Observable<UserResponseDto> {
    return this.http.get<UserResponseDto>(`${this.apiUrl}/users/${id}`);
  }

  createUser(user: CreateUserDto): Observable<UserResponseDto> {
    return this.http.post<UserResponseDto>(`${this.apiUrl}/users`, user);
  }

  updateUser(id: string, user: UpdateUserDto): Observable<UserResponseDto> {
    return this.http.post<UserResponseDto>(`${this.apiUrl}/users/${id}`, user);
  }

  deleteUser(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/users/${id}`);
  }

  lockUser(id: string): Observable<UserResponseDto> {
    return this.http.post<UserResponseDto>(`${this.apiUrl}/users/${id}/lock`, {});
  }

  unlockUser(id: string): Observable<UserResponseDto> {
    return this.http.post<UserResponseDto>(`${this.apiUrl}/users/${id}/unlock`, {});
  }

  /** Admin: signs the account out everywhere (interactive and app sessions; PATs stay valid). */
  revokeUserSessions(id: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/users/${id}/sessions/revoke`, {});
  }

  confirmUserEmail(id: string): Observable<UserResponseDto> {
    return this.http.post<UserResponseDto>(`${this.apiUrl}/users/${id}/confirm-email`, {});
  }

  listTokenScopes(): Observable<PersonalAccessTokenScopeDto[]> {
    return this.http.get<PersonalAccessTokenScopeDto[]>(`${this.apiUrl}/auth/token-scopes`);
  }

  listPersonalAccessTokens(): Observable<PersonalAccessTokenResponseDto[]> {
    return this.http.get<PersonalAccessTokenResponseDto[]>(`${this.apiUrl}/auth/tokens`);
  }

  createPersonalAccessToken(dto: CreatePersonalAccessTokenDto): Observable<PersonalAccessTokenResponseDto> {
    return this.http.post<PersonalAccessTokenResponseDto>(`${this.apiUrl}/auth/tokens`, dto);
  }

  updatePersonalAccessToken(id: string, dto: UpdatePersonalAccessTokenDto): Observable<PersonalAccessTokenResponseDto> {
    return this.http.patch<PersonalAccessTokenResponseDto>(`${this.apiUrl}/auth/tokens/${id}`, dto);
  }

  revokePersonalAccessToken(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/auth/tokens/${id}`);
  }

  listUserPersonalAccessTokens(userId: string): Observable<PersonalAccessTokenResponseDto[]> {
    return this.http.get<PersonalAccessTokenResponseDto[]>(`${this.apiUrl}/users/${userId}/tokens`);
  }

  revokeUserPersonalAccessToken(userId: string, tokenId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/users/${userId}/tokens/${tokenId}`);
  }

  // --- Apps (admin) ---

  listApps(): Observable<IdentityAppResponseDto[]> {
    return this.http.get<IdentityAppResponseDto[]>(`${this.apiUrl}/apps`);
  }

  createApp(dto: IdentityAppInputDto): Observable<IdentityAppResponseDto> {
    return this.http.post<IdentityAppResponseDto>(`${this.apiUrl}/apps`, dto);
  }

  updateApp(id: string, dto: IdentityAppInputDto): Observable<IdentityAppResponseDto> {
    return this.http.patch<IdentityAppResponseDto>(`${this.apiUrl}/apps/${id}`, dto);
  }

  rotateAppSecret(id: string): Observable<IdentityAppResponseDto> {
    return this.http.post<IdentityAppResponseDto>(`${this.apiUrl}/apps/${id}/secret`, {});
  }

  deleteApp(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/apps/${id}`);
  }

  listAppGrants(appId: string): Observable<IdentityAppGrantResponseDto[]> {
    return this.http.get<IdentityAppGrantResponseDto[]>(`${this.apiUrl}/apps/${appId}/grants`);
  }

  revokeAppGrant(appId: string, grantId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/apps/${appId}/grants/${grantId}`);
  }

  revokeAllAppGrants(appId: string): Observable<{ revoked: number }> {
    return this.http.delete<{ revoked: number }>(`${this.apiUrl}/apps/${appId}/grants`);
  }

  // --- App authorization (grant page) and own authorized apps ---

  getAppAuthorization(request: AppAuthorizationRequestDto): Observable<AppAuthorizationInfoDto> {
    let params = new HttpParams().set('app_id', request.app_id);

    if (request.state) {
      params = params.set('state', request.state);
    }

    if (request.code_challenge) {
      params = params.set('code_challenge', request.code_challenge);
    }

    if (request.code_challenge_method) {
      params = params.set('code_challenge_method', request.code_challenge_method);
    }

    return this.http.get<AppAuthorizationInfoDto>(`${this.apiUrl}/auth/apps/authorize`, { params });
  }

  decideAppAuthorization(dto: AppAuthorizationDecisionDto): Observable<AppAuthorizationDecisionResponseDto> {
    return this.http.post<AppAuthorizationDecisionResponseDto>(`${this.apiUrl}/auth/apps/authorize`, dto);
  }

  listOwnAppGrants(): Observable<IdentityAppGrantResponseDto[]> {
    return this.http.get<IdentityAppGrantResponseDto[]>(`${this.apiUrl}/auth/apps/grants`);
  }

  revokeOwnAppGrant(grantId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/auth/apps/grants/${grantId}`);
  }
}
