import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { storeConsoleReturnUrl } from '@forepath/identity/frontend';

// Import from util-auth barrel directly to avoid circular dependency
// (feature-auth is re-exported from the @forepath/identity/frontend barrel)
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  API_KEY_STORAGE_KEY,
  appSession,
  hasMtlsCredential,
  IDENTITY_AUTH_ENVIRONMENT,
  isUsersConsoleJwtValid,
  OidcAuthService,
  startSamlLogin,
  usesAppSessionJwt,
  type IdentityAuthEnvironment,
} from '../../../../util-auth/src';

/** Send a signed-out user to the login page and remember the requested console page for after login. */
function toLogin(router: Router, requestedUrl: string) {
  storeConsoleReturnUrl(requestedUrl);

  return router.createUrlTree(['/login']);
}

/**
 * True when there is a valid, non-PAT console session (users / saml): the in-memory access token, or - after a
 * reload - one refreshed from the HttpOnly refresh cookie / desktop refresh token (a single attempt per page load).
 */
export async function hasValidConsoleSession(
  environment: Pick<IdentityAuthEnvironment, 'apiUrl' | 'authentication' | 'tenantId'>,
): Promise<boolean> {
  appSession.configureFromEnvironment(environment);

  try {
    return isUsersConsoleJwtValid(await appSession.getAccessToken());
  } catch {
    return false;
  }
}

/**
 * Guard that protects routes based on authentication configuration.
 * - 'oidc': requires an OIDC session; otherwise redirects to the identity provider (returning to the requested URL)
 * - 'saml': requires a valid console session; otherwise starts SAML sign-in at the API (returning to the requested URL)
 * - 'api-key': allows access if an API key exists in environment or localStorage
 * - 'mtls': allows access if a valid client certificate was selected at login (IndexedDB)
 * - 'users': allows access with a valid console session (in memory, or refreshed once after a reload)
 * - Personal access token JWTs (`amr` includes `pat`) are treated as logged out
 * - Otherwise, redirects to /login
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);
  const type = environment.authentication.type;

  if (type === 'oidc') {
    // The session lives in browser storage; the server render cannot decide.
    if (isPlatformServer(platformId)) {
      return true;
    }

    const oidcAuthService = inject(OidcAuthService);

    if (oidcAuthService.isLoggedIn()) {
      return true;
    }

    void oidcAuthService.login(state.url);

    return false;
  }

  if (type === 'api-key') {
    if (environment.authentication.apiKey || localStorage.getItem(API_KEY_STORAGE_KEY)) {
      return true;
    }

    return toLogin(router, state.url);
  }

  if (type === 'mtls') {
    // The credential lives in browser storage; the server render cannot decide.
    if (isPlatformServer(platformId)) {
      return true;
    }

    return hasMtlsCredential().then((hasCredential) => hasCredential || toLogin(router, state.url));
  }

  if (usesAppSessionJwt(type)) {
    // The session lives in browser memory / an API cookie; the server render cannot decide.
    if (isPlatformServer(platformId)) {
      return true;
    }

    return hasValidConsoleSession(environment).then((signedIn) => {
      if (signedIn) {
        return true;
      }

      if (type === 'saml') {
        void startSamlLogin(environment.apiUrl, state.url, environment.tenantId);

        return false;
      }

      return toLogin(router, state.url);
    });
  }

  // For other authentication types, redirect to login
  return toLogin(router, state.url);
};
