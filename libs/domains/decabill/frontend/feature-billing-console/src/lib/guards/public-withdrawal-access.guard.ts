import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import type { IdentityAuthEnvironment } from '@forepath/identity/frontend';
import {
  API_KEY_STORAGE_KEY,
  appSession,
  hasMtlsCredential,
  IDENTITY_AUTH_ENVIRONMENT,
  isUsersConsoleJwtValid,
  OidcAuthService,
  usesAppSessionJwt,
} from '@forepath/identity/frontend';

/**
 * Allows anonymous access to the public withdrawal page while sending already
 * authenticated users straight to their subscriptions instead of the shared
 * login redirect target (which is not a route in the billing console).
 */
export const publicWithdrawalAccessGuard: CanActivateFn = () => {
  const environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  const router = inject(Router);
  const subscriptionsUrl = router.createUrlTree(['/orders/subscriptions']);
  const type = environment.authentication.type;

  if (type === 'oidc') {
    return inject(OidcAuthService).isLoggedIn() ? subscriptionsUrl : true;
  }

  if (type === 'api-key') {
    if (environment.authentication.apiKey || localStorage.getItem(API_KEY_STORAGE_KEY)) {
      return subscriptionsUrl;
    }

    return true;
  }

  if (type === 'mtls') {
    return hasMtlsCredential().then((hasCredential) => (hasCredential ? subscriptionsUrl : true));
  }

  if (usesAppSessionJwt(type)) {
    // In-memory session access token, or one refresh from the HttpOnly cookie after a reload.
    appSession.configureFromEnvironment(environment);

    return appSession
      .getAccessToken()
      .catch(() => null)
      .then((token) => (isUsersConsoleJwtValid(token) ? subscriptionsUrl : true));
  }

  return true;
};
