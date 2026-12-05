import { HttpErrorResponse, type HttpEvent, HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  appSession,
  clearMtlsCredential,
  IDENTITY_AUTH_ENVIRONMENT,
  isUrlWithinApiBase,
  usesAppSessionJwt,
  usesStaticCredential,
} from '@forepath/identity/frontend';
import { Store } from '@ngrx/store';
import { catchError, from, type Observable, switchMap, tap, throwError } from 'rxjs';

import {
  APP_AUTHORIZATION_2FA_INVALID_CODE,
  APP_AUTHORIZATION_2FA_REQUIRED_CODE,
  EMAIL_NOT_CONFIRMED_CODE,
  LOGIN_2FA_INVALID_CODE,
  LOGIN_2FA_REQUIRED_CODE,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
  STEP_UP_REQUIRED_CODE,
} from '../constants/auth-error.constants';
import { logout } from '../state/authentication/authentication.actions';

/** localStorage key for api-key auth; mirrors auth interceptor / effects. */
const API_KEY_STORAGE_KEY = 'agent-controller-api-key';
/**
 * Public auth endpoints where 401 is a form challenge (wrong password, 2FA, etc.),
 * not an expired session. Also excludes logout to avoid re-entry while logout$ runs.
 */
const INTERACTIVE_AUTH_PATH_SUFFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/confirm-email',
  '/auth/request-password-reset',
  '/auth/reset-password',
  '/auth/logout',
  '/auth/refresh',
  '/auth/saml/token',
] as const;
/**
 * Interactive 401 messages that must not force logout (e.g. wrong current password).
 * Session/auth-mode failures use other messages or the generic Nest "Unauthorized".
 */
const INTERACTIVE_AUTH_MESSAGES = new Set([
  'Invalid email or password',
  'Current password is incorrect',
  'This account uses external authentication (OIDC / SAML).',
]);
const INTERACTIVE_AUTH_CODES = new Set([
  EMAIL_NOT_CONFIRMED_CODE,
  LOGIN_2FA_REQUIRED_CODE,
  LOGIN_2FA_INVALID_CODE,
  APP_AUTHORIZATION_2FA_REQUIRED_CODE,
  APP_AUTHORIZATION_2FA_INVALID_CODE,
  // Step-up of sensitive actions (PAT creation, …): the form asks again or offers a new sign-in.
  STEP_UP_REQUIRED_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
  STEP_UP_2FA_INVALID_CODE,
]);
/** Prevents a burst of parallel 401s from dispatching logout repeatedly. */
let invalidAuthHandlingInProgress = false;

function getApiErrorMessage(error: HttpErrorResponse): string {
  const message = error.error?.message;

  if (typeof message === 'string') {
    return message;
  }

  if (Array.isArray(message)) {
    return message.join(' ');
  }

  return '';
}

function getApiErrorCode(error: HttpErrorResponse): string {
  const code = error.error?.code;

  return typeof code === 'string' ? code : '';
}

function isInteractiveAuthPath(url: string): boolean {
  try {
    const pathname = new URL(url, 'http://localhost').pathname.replace(/\/+$/, '');

    return INTERACTIVE_AUTH_PATH_SUFFIXES.some((suffix) => pathname.endsWith(suffix));
  } catch {
    return INTERACTIVE_AUTH_PATH_SUFFIXES.some((suffix) => url.includes(suffix));
  }
}

function isInteractiveAuthFailure(error: HttpErrorResponse, requestUrl: string): boolean {
  if (isInteractiveAuthPath(requestUrl) || isInteractiveAuthPath(error.url ?? '')) {
    return true;
  }

  const code = getApiErrorCode(error);

  if (code && INTERACTIVE_AUTH_CODES.has(code)) {
    return true;
  }

  const text = getApiErrorMessage(error);

  return text !== '' && INTERACTIVE_AUTH_MESSAGES.has(text);
}

/**
 * Any API 401 means credentials are no longer accepted (expired session, auth-mode
 * switch, rejected IdP token, invalid API key), except interactive form
 * challenges on public auth endpoints / known password-check messages.
 */
function isInvalidAuthError(error: HttpErrorResponse, requestUrl: string): boolean {
  if (error.status !== 401) {
    return false;
  }

  return !isInteractiveAuthFailure(error, requestUrl);
}

function requestMatchesAuthApi(
  url: string,
  apiUrl: string | undefined,
  additionalApiUrls: readonly string[] | undefined,
): boolean {
  const bases = [apiUrl, ...(additionalApiUrls ?? [])].filter((b): b is string => !!b);

  return bases.some((base) => isUrlWithinApiBase(url, base));
}

function bearerToken(request: HttpRequest<unknown>): string | null {
  const authorization = request.headers.get('Authorization');

  return authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : null;
}

/**
 * On invalid-auth 401 for users, saml, oidc, api-key or mtls: clears stored credentials when
 * applicable, dispatches {@link logout}, and navigates to `/login` immediately for
 * users, saml, api-key and mtls (the OIDC provider logout redirect stays on the logout effect).
 *
 * users / saml: a rejected access token is refreshed once and the request retried with the new token before the
 * session counts as invalid (the access token may have expired or been revoked while the session lives on).
 */
export const usersSessionInvalidatedInterceptor: HttpInterceptorFn = (req, next) => {
  const authEnv = inject(IDENTITY_AUTH_ENVIRONMENT);
  const store = inject(Store, { optional: true });
  const router = inject(Router, { optional: true });
  const authType = authEnv.authentication.type;

  if (!usesAppSessionJwt(authType) && authType !== 'oidc' && !usesStaticCredential(authType)) {
    return next(req);
  }

  if (!requestMatchesAuthApi(req.url, authEnv.apiUrl, authEnv.additionalApiUrls)) {
    return next(req);
  }

  const invalidate = (error: HttpErrorResponse): Observable<never> => {
    if (invalidAuthHandlingInProgress) {
      return throwError(() => error);
    }

    invalidAuthHandlingInProgress = true;

    if (usesAppSessionJwt(authType)) {
      appSession.end();
    }

    if (authType === 'api-key') {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    }

    if (authType === 'mtls') {
      // Rejected certificate (expired, revoked, untrusted): drop it so the login page asks for a new one.
      void clearMtlsCredential();
    }

    if (store) {
      store.dispatch(logout({}));
    }

    if ((usesAppSessionJwt(authType) || usesStaticCredential(authType)) && router) {
      void router.navigate(['/login']);
    } else if (!store && router) {
      void router.navigate(['/login']);
    }

    return throwError(() => error);
  };
  const send = (request: HttpRequest<unknown>, retried: boolean): Observable<HttpEvent<unknown>> =>
    next(request).pipe(
      tap(() => {
        invalidAuthHandlingInProgress = false;
      }),
      catchError((error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || !isInvalidAuthError(error, request.url)) {
          return throwError(() => error);
        }

        if (!usesAppSessionJwt(authType) || retried) {
          return invalidate(error);
        }

        // One refresh (shared with concurrent 401s) and one retry; then the session counts as invalid.
        return from(appSession.refreshAfterRejection(bearerToken(request))).pipe(
          catchError(() => [null]),
          switchMap((token) =>
            token ? send(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }), true) : invalidate(error),
          ),
        );
      }),
    );

  appSession.configureFromEnvironment(authEnv);

  return send(req, false);
};

/** Resets in-flight guard between unit tests. */
export function resetUsersSessionInvalidationStateForTests(): void {
  invalidAuthHandlingInProgress = false;
}

export function getUsersSessionInvalidationInterceptor(): HttpInterceptorFn {
  return usersSessionInvalidatedInterceptor;
}
