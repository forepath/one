import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import {
  IDENTITY_AUTH_ENVIRONMENT,
  startSamlLogin,
  storePostLoginReturnUrl,
  usesAppSessionJwt,
  type IdentityAuthEnvironment,
} from '@forepath/identity/frontend';

import { authGuard, hasValidConsoleSession } from './auth.guard';

/**
 * Grant page guard: the user must be signed in interactively.
 * - users / saml mode: without a valid console session (in memory, or refreshed once after a reload), remember the
 *   grant URL and send the user to sign in (login page / SAML sign-in); sign-in resumes the grant page afterwards.
 * - oidc mode: the provider login redirects back to the requested URL.
 * - api-key / mtls mode: apps are not available.
 */
export const appAuthorizeGuard: CanActivateFn = (route, state) => {
  const environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  const router = inject(Router);
  const type = environment.authentication.type;

  if (usesAppSessionJwt(type)) {
    if (isPlatformServer(inject(PLATFORM_ID))) {
      return true;
    }

    return hasValidConsoleSession(environment).then((signedIn) => {
      if (signedIn) {
        return true;
      }

      storePostLoginReturnUrl(state.url);

      if (type === 'saml') {
        void startSamlLogin(environment.apiUrl, state.url, environment.tenantId);

        return false;
      }

      return router.createUrlTree(['/login']);
    });
  }

  if (type === 'oidc') {
    return authGuard(route, state);
  }

  return router.createUrlTree(['/']);
};
