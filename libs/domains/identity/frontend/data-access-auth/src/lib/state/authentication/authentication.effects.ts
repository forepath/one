import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import type { IdentityAuthEnvironment } from '@forepath/identity/frontend';
import {
  appSession,
  clearMtlsCredential,
  hasMtlsCredential,
  IDENTITY_AUTH_ENVIRONMENT,
  importMtlsCredential,
  jwtPayloadHasPatAmr,
  MtlsCredentialError,
  OidcAuthService,
  parseJwtPayload,
  saveMtlsCredential,
  startSamlLogin,
  usesAppSessionJwt,
  createWebAuthnCredential,
  WebAuthnClientError,
} from '@forepath/identity/frontend';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import {
  catchError,
  EMPTY,
  exhaustMap,
  filter,
  from,
  map,
  type Observable,
  of,
  race,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import {
  consumePostLoginReturnUrl,
  EMAIL_NOT_CONFIRMED_CODE,
  isAllowedConsoleReturnUrl,
  LOGIN_2FA_INVALID_CODE,
  LOGIN_2FA_REQUIRED_CODE,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
} from '../../constants/auth-error.constants';
import { AuthService, LOGIN_SUCCESS_REDIRECT_TARGET } from '../../services/auth.service';
import { pendingLoginChallenge, pendingLoginPassword } from '../../services/pending-login';
import { readSecondFactorChallenge } from '../../services/second-factor';

import {
  addWebAuthnCredential,
  addWebAuthnCredentialFailure,
  addWebAuthnCredentialSuccess,
  adminClearTotp,
  adminClearTotpFailure,
  adminClearTotpSuccess,
  adminClearWebAuthn,
  adminClearWebAuthnFailure,
  adminClearWebAuthnSuccess,
  loadWebAuthnCredentials,
  loadWebAuthnCredentialsFailure,
  loadWebAuthnCredentialsSuccess,
  removeWebAuthnCredential,
  removeWebAuthnCredentialFailure,
  removeWebAuthnCredentialSuccess,
  renameWebAuthnCredential,
  renameWebAuthnCredentialFailure,
  renameWebAuthnCredentialSuccess,
  changePassword,
  changePasswordFailure,
  changePasswordSuccess,
  checkAuthentication,
  checkAuthenticationFailure,
  checkAuthenticationSuccess,
  confirmEmail,
  confirmEmailFailure,
  confirmEmailSuccess,
  confirmTotp,
  confirmTotpFailure,
  confirmTotpSuccess,
  createUser,
  createUserFailure,
  createUserSuccess,
  deleteUser,
  deleteUserFailure,
  deleteUserSuccess,
  disableEmail2fa,
  disableEmail2faFailure,
  disableEmail2faSuccess,
  disableTotp,
  disableTotpFailure,
  disableTotpSuccess,
  enableEmail2fa,
  enableEmail2faFailure,
  enableEmail2faSuccess,
  lockUser,
  lockUserFailure,
  lockUserSuccess,
  loadTwoFactorStatus,
  loadTwoFactorStatusFailure,
  loadTwoFactorStatusSuccess,
  loadUsers,
  loadUsersBatch,
  loadUsersFailure,
  loadUsersSuccess,
  login,
  loginFailure,
  loginSuccess,
  logout,
  logoutFailure,
  logoutSuccess,
  register,
  registerFailure,
  registerSuccess,
  requestPasswordReset,
  requestPasswordResetFailure,
  requestPasswordResetSuccess,
  resetPassword,
  resetPasswordFailure,
  resetPasswordSuccess,
  setupTotp,
  setupTotpFailure,
  setupTotpSuccess,
  unlockUser,
  unlockUserFailure,
  unlockUserSuccess,
  confirmUserEmail,
  confirmUserEmailFailure,
  confirmUserEmailSuccess,
  updateUser,
  updateUserFailure,
  updateUserSuccess,
} from './authentication.actions';
import { resolveUserRole, type UserRole } from './authentication.types';

const API_KEY_STORAGE_KEY = 'agent-controller-api-key';

function normalizeError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.error?.message) {
    return error.error.message;
  }

  if (error instanceof HttpErrorResponse && error.error?.error) {
    return typeof error.error.error === 'string' ? error.error.error : String(error.error.error);
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }

  return 'An unexpected authentication error occurred';
}

function isEmailNotConfirmedError(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
    return false;
  }

  return (error.error as { code?: unknown }).code === EMAIL_NOT_CONFIRMED_CODE;
}

const LOGIN_2FA_CODES = [LOGIN_2FA_REQUIRED_CODE, LOGIN_2FA_INVALID_CODE] as const;
const STEP_UP_2FA_CODES = [STEP_UP_2FA_REQUIRED_CODE, STEP_UP_2FA_INVALID_CODE] as const;

/** Message of a failed security key ceremony (browser prompt or API answer). */
function webAuthnErrorMessage(error: unknown): string {
  if (error instanceof WebAuthnClientError) {
    switch (error.reason) {
      case 'cancelled':
        return $localize`:@@dataAccessAuth-webauthnCancelled:The security key prompt was cancelled or timed out. Please try again.`;
      case 'already-registered':
        return $localize`:@@dataAccessAuth-webauthnAlreadyRegistered:This security key or passkey is already registered.`;
      case 'unsupported':
        return $localize`:@@dataAccessAuth-webauthnUnsupported:Security keys and passkeys are not available in this browser or app.`;
      default:
        return $localize`:@@dataAccessAuth-webauthnFailed:The security key could not be used. Please try again.`;
    }
  }

  return normalizeError(error);
}

/** Reads a selected file; certificate files are small text (PEM). */
function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/** Max accepted size of a selected certificate / key file (PEM bundles are a few KB). */
const MAX_CERTIFICATE_FILE_BYTES = 256 * 1024;

/** mtls: import the selected certificate (+ key) as a non-extractable signing credential and store it. */
async function importCertificateFiles(certificate: Blob, privateKey?: Blob): Promise<void> {
  if (certificate.size > MAX_CERTIFICATE_FILE_BYTES || (privateKey?.size ?? 0) > MAX_CERTIFICATE_FILE_BYTES) {
    throw new MtlsCredentialError('The selected file is too large to be a PEM certificate or key.');
  }

  const [certificateText, privateKeyText] = await Promise.all([
    readBlobText(certificate),
    privateKey ? readBlobText(privateKey) : Promise.resolve(undefined),
  ]);
  const credential = await importMtlsCredential(certificateText, privateKeyText);

  await saveMtlsCredential(credential);
}

export const login$ = createEffect(
  (
    actions$ = inject(Actions),
    authEnvironment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT),
    oidcAuthService = inject(OidcAuthService),
    authService = inject(AuthService, { optional: true }),
  ) => {
    return actions$.pipe(
      ofType(login),
      switchMap(({ apiKey, email, password, code, method, webauthn, certificate, privateKey }) => {
        if (authEnvironment.authentication.type === 'mtls') {
          if (!certificate) {
            return of(loginFailure({ error: 'A client certificate is required for authentication' }));
          }

          return from(importCertificateFiles(certificate, privateKey)).pipe(
            map(() => loginSuccess({ authenticationType: 'mtls' })),
            catchError((error) =>
              of(
                loginFailure({
                  error:
                    error instanceof MtlsCredentialError
                      ? error.message
                      : 'The certificate could not be read. Select a PEM certificate and its private key.',
                }),
              ),
            ),
          );
        }

        if (authEnvironment.authentication.type === 'api-key') {
          const keyToStore = apiKey || authEnvironment.authentication.apiKey;

          if (keyToStore) {
            localStorage.setItem(API_KEY_STORAGE_KEY, keyToStore);

            return of(loginSuccess({ authenticationType: 'api-key' }));
          }

          return of(loginFailure({ error: 'API key is required for authentication' }));
        }

        // External sign-in: the browser leaves for the identity provider; the session is established on return
        // (OIDC: app initializer, SAML: /login/saml/callback). Resume the grant page when login started there.
        if (authEnvironment.authentication.type === 'oidc') {
          return from(oidcAuthService.login(consumePostLoginReturnUrl() ?? undefined)).pipe(
            switchMap(() => EMPTY),
            catchError((error) => of(loginFailure({ error: normalizeError(error) }))),
          );
        }

        if (authEnvironment.authentication.type === 'saml') {
          return from(
            startSamlLogin(authEnvironment.apiUrl, consumePostLoginReturnUrl() ?? undefined, authEnvironment.tenantId),
          ).pipe(
            switchMap(() => EMPTY),
            catchError((error) => of(loginFailure({ error: normalizeError(error) }))),
          );
        }

        if (authEnvironment.authentication.type === 'users' && authService && email && password) {
          return authService.login(email, password, { code, method, webauthn }).pipe(
            map((res) => {
              pendingLoginPassword.clear();
              pendingLoginChallenge.clear();
              // Access token in memory only; the refresh token is an HttpOnly cookie (or desktop storage).
              appSession.establish(res);

              return loginSuccess({
                authenticationType: 'users',
                user: res.user,
              });
            }),
            catchError((error) => {
              const challenge = readSecondFactorChallenge(error, LOGIN_2FA_CODES);

              if (challenge) {
                // The challenge carries fresh WebAuthn request options for the next attempt.
                pendingLoginChallenge.set(challenge);

                if (challenge.code === LOGIN_2FA_REQUIRED_CODE) {
                  // In memory only (never web storage or the action): a reload asks for the password again.
                  pendingLoginPassword.set(password);

                  return of(
                    loginFailure({
                      error: normalizeError(error),
                      login2fa: { email, method: challenge.method, methods: challenge.methods },
                    }),
                  );
                }

                return of(loginFailure({ error: normalizeError(error) }));
              }

              return of(
                loginFailure({
                  error: normalizeError(error),
                  confirmEmail: isEmailNotConfirmedError(error) ? email : undefined,
                }),
              );
            }),
          );
        }

        return of(loginFailure({ error: 'Authentication service not available' }));
      }),
    );
  },
  { functional: true },
);

export const loginSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router), redirectTarget = inject(LOGIN_SUCCESS_REDIRECT_TARGET)) => {
    return actions$.pipe(
      ofType(loginSuccess),
      tap(() => {
        // Resume the app grant page when login was started from it (allowlisted in-app URL only).
        const returnUrl = consumePostLoginReturnUrl();

        if (returnUrl) {
          router.navigateByUrl(returnUrl);

          return;
        }

        router.navigate(redirectTarget);
      }),
    );
  },
  { functional: true, dispatch: false },
);

/**
 * Enforced 2FA: after the first password sign-in without backup codes, open the backup codes page once (it creates and
 * shows them for this fresh session). Runs after the regular post-login navigation and keeps its target as return URL.
 */
export const backupCodesSetupRedirect$ = createEffect(
  (
    actions$ = inject(Actions),
    router = inject(Router),
    authEnvironment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT),
    authService = inject(AuthService, { optional: true }),
  ) => {
    return actions$.pipe(
      ofType(loginSuccess),
      filter(
        ({ authenticationType }) => authenticationType === 'users' && authEnvironment.authentication.type === 'users',
      ),
      // Wait for the regular post-login navigation, at most a few seconds. Its target becomes the return URL as it was
      // requested: pages drop one-time parameters (`?order=true&…`) from the URL as soon as they open.
      switchMap(() => {
        let target = router.currentNavigation()?.extractedUrl.toString() ?? null;

        return race(
          router.events.pipe(
            tap((event) => {
              if (event instanceof NavigationStart) {
                target ??= event.url;
              }
            }),
            filter((event) => event instanceof NavigationEnd),
            take(1),
          ),
          timer(3000),
        ).pipe(
          take(1),
          switchMap(() => (authService ? authService.getTwoFactorStatus() : EMPTY)),
          filter((status) => status.backupCodesSetupRequired === true),
          tap(() => {
            const returnUrl = [target, router.url].find((url) => isAllowedConsoleReturnUrl(url));

            void router.navigate(['/backup-codes'], { queryParams: returnUrl ? { returnUrl } : {} });
          }),
          catchError(() => EMPTY),
        );
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const loginEmailNotConfirmedRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(loginFailure),
      tap(({ confirmEmail }) => {
        if (!confirmEmail) {
          return;
        }

        router.navigate(['/confirm-email'], {
          queryParams: { email: confirmEmail },
        });
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const loginTwoFactorRequiredRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(loginFailure),
      tap(({ login2fa }) => {
        if (!login2fa) {
          return;
        }

        router.navigate(['/login-2fa'], {
          queryParams: { email: login2fa.email, method: login2fa.method },
        });
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const logout$ = createEffect(
  (
    actions$ = inject(Actions),
    authEnvironment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT),
    oidcAuthService = inject(OidcAuthService),
    authService = inject(AuthService, { optional: true }),
  ) => {
    return actions$.pipe(
      ofType(logout),
      switchMap(({ invalidateAllSessions }) => {
        if (authEnvironment.authentication.type === 'api-key') {
          localStorage.removeItem(API_KEY_STORAGE_KEY);

          return of(logoutSuccess());
        }

        if (authEnvironment.authentication.type === 'mtls') {
          return from(clearMtlsCredential()).pipe(
            map(() => logoutSuccess()),
            catchError(() => of(logoutSuccess())),
          );
        }

        if (authEnvironment.authentication.type === 'oidc') {
          return from(oidcAuthService.logout()).pipe(
            map(() => logoutSuccess()),
            catchError((error) => of(logoutFailure({ error: normalizeError(error) }))),
          );
        }

        // users / saml: revoke the session at the API (also clears the refresh cookie), then end it locally either
        // way (memory, CSRF token, desktop refresh token) and tell the other tabs.
        if (usesAppSessionJwt(authEnvironment.authentication.type) && authService) {
          return authService.logout(invalidateAllSessions === true).pipe(
            map(() => {
              appSession.end();

              return logoutSuccess();
            }),
            catchError(() => {
              appSession.end();

              return of(logoutSuccess());
            }),
          );
        }

        if (usesAppSessionJwt(authEnvironment.authentication.type)) {
          appSession.end();

          return of(logoutSuccess());
        }

        return of(logoutSuccess());
      }),
    );
  },
  { functional: true },
);

/**
 * users / saml: the session ended outside this tab's own logout (signed out in another tab, or the refresh token was
 * rejected): reset the state and go to the login page.
 */
export const appSessionEnded$ = createEffect(
  (authEnvironment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT)) => {
    if (!usesAppSessionJwt(authEnvironment.authentication.type)) {
      return EMPTY;
    }

    return appSession.ended$.pipe(
      map(() => {
        pendingLoginPassword.clear();

        return logoutSuccess();
      }),
    );
  },
  { functional: true },
);

export const logoutSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(logoutSuccess),
      tap(() => {
        router.navigate(['/login']);
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const checkAuthentication$ = createEffect(
  (
    actions$ = inject(Actions),
    authEnvironment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT),
    oidcAuthService = inject(OidcAuthService),
    authService = inject(AuthService, { optional: true }),
  ) => {
    return actions$.pipe(
      ofType(checkAuthentication),
      switchMap(() => {
        if (authEnvironment.authentication.type === 'api-key') {
          const envApiKey = authEnvironment.authentication.apiKey;
          const storedApiKey = localStorage.getItem(API_KEY_STORAGE_KEY);
          const isAuthenticated = !!(envApiKey || storedApiKey);

          return of(
            checkAuthenticationSuccess({
              isAuthenticated,
              authenticationType: isAuthenticated ? 'api-key' : undefined,
            }),
          );
        }

        if (authEnvironment.authentication.type === 'mtls') {
          return from(hasMtlsCredential()).pipe(
            map((isAuthenticated) =>
              checkAuthenticationSuccess({
                isAuthenticated,
                authenticationType: isAuthenticated ? 'mtls' : undefined,
              }),
            ),
            catchError(() => of(checkAuthenticationSuccess({ isAuthenticated: false }))),
          );
        }

        if (authEnvironment.authentication.type === 'oidc') {
          if (!oidcAuthService.isLoggedIn()) {
            return of(checkAuthenticationSuccess({ isAuthenticated: false }));
          }

          const profile = oidcAuthService.getProfile();
          // Roles live in the API's users table (never in IdP claims): ask the API instead of reading the token.
          const role$: Observable<UserRole> = authService ? authService.getSessionRole() : of<UserRole>('user');

          return role$.pipe(
            map((role) =>
              checkAuthenticationSuccess({
                isAuthenticated: true,
                authenticationType: 'oidc',
                user: profile ? { id: profile.sub, email: profile.email ?? '', role } : undefined,
              }),
            ),
            catchError((error) => of(checkAuthenticationFailure({ error: normalizeError(error) }))),
          );
        }

        if (usesAppSessionJwt(authEnvironment.authentication.type)) {
          const sessionType = authEnvironment.authentication.type as 'users' | 'saml';

          appSession.configureFromEnvironment(authEnvironment);

          // In-memory access token, or one refresh from the HttpOnly cookie / desktop refresh token after a reload.
          return from(appSession.getAccessToken()).pipe(
            map((jwt) => {
              const payload = jwt ? parseJwtPayload(jwt) : null;

              if (!payload || jwtPayloadHasPatAmr(payload)) {
                return checkAuthenticationSuccess({ isAuthenticated: false });
              }

              const roles = Array.isArray(payload['roles'])
                ? payload['roles'].filter((role): role is string => typeof role === 'string')
                : [];
              const role = resolveUserRole(roles);
              const user =
                typeof payload['sub'] === 'string' && typeof payload['email'] === 'string'
                  ? { id: payload['sub'], email: payload['email'], role }
                  : undefined;

              return checkAuthenticationSuccess({ isAuthenticated: true, authenticationType: sessionType, user });
            }),
            catchError(() => of(checkAuthenticationSuccess({ isAuthenticated: false }))),
          );
        }

        return of(checkAuthenticationSuccess({ isAuthenticated: false }));
      }),
    );
  },
  { functional: true },
);

// --- Users auth effects ---

export const register$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(register),
      switchMap(({ email, password }) =>
        authService.register(email, password).pipe(
          map((res) =>
            registerSuccess({
              user: res.user,
              message: res.message,
              emailConfirmed: res.emailConfirmed,
            }),
          ),
          catchError((error) => of(registerFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const registerSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(registerSuccess),
      tap(({ user, emailConfirmed }) => {
        if (emailConfirmed) {
          router.navigate(['/login']);

          return;
        }

        router.navigate(['/confirm-email'], {
          queryParams: { email: user.email },
        });
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const confirmEmail$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(confirmEmail),
      switchMap(({ email, code }) =>
        authService.confirmEmail(email, code).pipe(
          map(() => confirmEmailSuccess()),
          catchError((error) => of(confirmEmailFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const confirmEmailSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(confirmEmailSuccess),
      tap(() => {
        router.navigate(['/login']);
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const requestPasswordReset$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(requestPasswordReset),
      switchMap(({ email }) =>
        authService.requestPasswordReset(email).pipe(
          map(() => requestPasswordResetSuccess({ email })),
          catchError((error) => of(requestPasswordResetFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const requestPasswordResetSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(requestPasswordResetSuccess),
      tap(({ email }) => {
        router.navigate(['/request-password-reset-confirmation'], {
          queryParams: email ? { email } : {},
        });
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const resetPassword$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(resetPassword),
      switchMap(({ email, code, newPassword }) =>
        authService.resetPassword(email, code, newPassword).pipe(
          map(() => resetPasswordSuccess()),
          catchError((error) => of(resetPasswordFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const resetPasswordSuccessRedirect$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) => {
    return actions$.pipe(
      ofType(resetPasswordSuccess),
      tap(() => {
        router.navigate(['/login']);
      }),
    );
  },
  { functional: true, dispatch: false },
);

export const changePassword$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(changePassword),
      switchMap(({ currentPassword, newPassword, newPasswordConfirmation }) =>
        authService.changePassword(currentPassword, newPassword, newPasswordConfirmation).pipe(
          map((response) => {
            // The API rotates the session (other sessions are revoked): adopt the new access token.
            appSession.establish(response);

            return changePasswordSuccess({ message: response.message });
          }),
          catchError((error) => of(changePasswordFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

// --- Admin users effects ---

const USERS_BATCH_SIZE = 10;

export const loadUsers$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(loadUsers),
      switchMap(() => {
        const batchParams = { limit: USERS_BATCH_SIZE, offset: 0 };

        return authService.listUsers(batchParams).pipe(
          switchMap((users) => {
            if (users.length === 0) {
              return of(loadUsersSuccess({ users: [] }));
            }

            if (users.length < USERS_BATCH_SIZE) {
              return of(loadUsersSuccess({ users }));
            }

            return of(loadUsersBatch({ offset: USERS_BATCH_SIZE, accumulatedUsers: users }));
          }),
          catchError((error) => of(loadUsersFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

export const loadUsersBatch$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(loadUsersBatch),
      switchMap(({ offset, accumulatedUsers }) => {
        const batchParams = { limit: USERS_BATCH_SIZE, offset };

        return authService.listUsers(batchParams).pipe(
          switchMap((users) => {
            const newAccumulated = [...accumulatedUsers, ...users];

            if (users.length === 0) {
              return of(loadUsersSuccess({ users: newAccumulated }));
            }

            if (users.length < USERS_BATCH_SIZE) {
              return of(loadUsersSuccess({ users: newAccumulated }));
            }

            return of(loadUsersBatch({ offset: offset + USERS_BATCH_SIZE, accumulatedUsers: newAccumulated }));
          }),
          catchError((error) => of(loadUsersFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

export const createUser$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(createUser),
      switchMap(({ user }) =>
        authService.createUser(user).pipe(
          map((created) => createUserSuccess({ user: created })),
          catchError((error) => of(createUserFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateUser$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(updateUser),
      switchMap(({ id, user }) =>
        authService.updateUser(id, user).pipe(
          map((updated) => updateUserSuccess({ user: updated })),
          catchError((error) => of(updateUserFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteUser$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(deleteUser),
      switchMap(({ id }) =>
        authService.deleteUser(id).pipe(
          map(() => deleteUserSuccess({ id })),
          catchError((error) => of(deleteUserFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const lockUser$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(lockUser),
      switchMap(({ id }) =>
        authService.lockUser(id).pipe(
          map((user) => lockUserSuccess({ user })),
          catchError((error) => of(lockUserFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const confirmUserEmail$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(confirmUserEmail),
      switchMap(({ id }) =>
        authService.confirmUserEmail(id).pipe(
          map((user) => confirmUserEmailSuccess({ user })),
          catchError((error) => of(confirmUserEmailFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const unlockUser$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(unlockUser),
      switchMap(({ id }) =>
        authService.unlockUser(id).pipe(
          map((user) => unlockUserSuccess({ user })),
          catchError((error) => of(unlockUserFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

// --- Login 2FA self-service effects ---

export const loadTwoFactorStatus$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(loadTwoFactorStatus),
      switchMap(() =>
        authService.getTwoFactorStatus().pipe(
          map((status) => loadTwoFactorStatusSuccess({ status })),
          catchError((error) => of(loadTwoFactorStatusFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const enableEmail2fa$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(enableEmail2fa),
      switchMap(({ code }) =>
        authService.enableEmail2fa(code).pipe(
          map((res) => enableEmail2faSuccess({ message: res.message, pending: res.pending })),
          catchError((error) => of(enableEmail2faFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const disableEmail2fa$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(disableEmail2fa),
      switchMap(({ currentPassword }) =>
        authService.disableEmail2fa(currentPassword).pipe(
          map((res) => disableEmail2faSuccess({ message: res.message })),
          catchError((error) => of(disableEmail2faFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const setupTotp$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(setupTotp),
      switchMap(({ currentPassword }) =>
        authService.setupTotp(currentPassword).pipe(
          map((setup) => setupTotpSuccess({ setup })),
          catchError((error) => of(setupTotpFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const confirmTotp$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(confirmTotp),
      switchMap(({ code }) =>
        authService.confirmTotp(code).pipe(
          map((res) => {
            appSession.establish(res);

            return confirmTotpSuccess({ message: res.message });
          }),
          catchError((error) => of(confirmTotpFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const disableTotp$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(disableTotp),
      switchMap(({ code, currentPassword }) =>
        authService.disableTotp(code, currentPassword).pipe(
          map((res) => {
            appSession.establish(res);

            return disableTotpSuccess({ message: res.message });
          }),
          catchError((error) => of(disableTotpFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const adminClearTotp$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(adminClearTotp),
      switchMap(({ userId }) =>
        authService.adminClearUserTotp(userId).pipe(
          map((res) => adminClearTotpSuccess({ message: res.message, userId })),
          catchError((error) => of(adminClearTotpFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadWebAuthnCredentials$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(loadWebAuthnCredentials),
      switchMap(() =>
        authService.listWebAuthnCredentials().pipe(
          map((credentials) => loadWebAuthnCredentialsSuccess({ credentials })),
          catchError((error) => of(loadWebAuthnCredentialsFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

/**
 * Adds a security key / passkey: creation options (password, plus the current second factor when the account has a
 * strong one; `STEP_UP_2FA_REQUIRED` comes back as `challenge`), the browser prompt, then the registration.
 */
export const addWebAuthnCredential$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(addWebAuthnCredential),
      // exhaustMap semantics: one ceremony at a time (a second click while the prompt is open is ignored).
      exhaustMap(({ currentPassword, name, proof }) =>
        authService.beginWebAuthnRegistration(currentPassword, proof).pipe(
          switchMap((options) => from(createWebAuthnCredential(options))),
          switchMap((response) => authService.completeWebAuthnRegistration(name, response)),
          map((res) => {
            appSession.establish(res);

            return addWebAuthnCredentialSuccess({ message: res.message, credential: res.credential });
          }),
          catchError((error) =>
            of(
              addWebAuthnCredentialFailure({
                error: webAuthnErrorMessage(error),
                challenge: readSecondFactorChallenge(error, STEP_UP_2FA_CODES),
              }),
            ),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const renameWebAuthnCredential$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(renameWebAuthnCredential),
      switchMap(({ id, name }) =>
        authService.renameWebAuthnCredential(id, name).pipe(
          map((credential) => renameWebAuthnCredentialSuccess({ credential })),
          catchError((error) => of(renameWebAuthnCredentialFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const removeWebAuthnCredential$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(removeWebAuthnCredential),
      exhaustMap(({ id, currentPassword, proof }) =>
        authService.removeWebAuthnCredential(id, currentPassword, proof).pipe(
          map((res) => {
            appSession.establish(res);

            return removeWebAuthnCredentialSuccess({ message: res.message, id });
          }),
          catchError((error) =>
            of(
              removeWebAuthnCredentialFailure({
                error: normalizeError(error),
                challenge: readSecondFactorChallenge(error, STEP_UP_2FA_CODES),
              }),
            ),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const adminClearWebAuthn$ = createEffect(
  (actions$ = inject(Actions), authService = inject(AuthService)) => {
    return actions$.pipe(
      ofType(adminClearWebAuthn),
      switchMap(({ userId }) =>
        authService.adminClearUserWebAuthn(userId).pipe(
          map((res) => adminClearWebAuthnSuccess({ message: res.message, userId })),
          catchError((error) => of(adminClearWebAuthnFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

/** Reload 2FA status after successful self-service mutations (except pending email confirm). */
export const reloadTwoFactorStatusAfterMutation$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(
        enableEmail2faSuccess,
        disableEmail2faSuccess,
        confirmTotpSuccess,
        disableTotpSuccess,
        addWebAuthnCredentialSuccess,
        removeWebAuthnCredentialSuccess,
      ),
      filter((action) => !(action.type === enableEmail2faSuccess.type && action.pending === true)),
      map(() => loadTwoFactorStatus()),
    );
  },
  { functional: true },
);
