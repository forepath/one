import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { map, switchMap, take } from 'rxjs';

/**
 * Guard that protects administration routes (admin or manager role) with users, oidc or saml authentication.
 * Must be used after authGuard. Redirects to the role home (/) if the user is neither admin nor manager
 * or if authentication type is not users/oidc/saml.
 *
 * Dispatches checkAuthentication and waits for it to complete before evaluating access,
 * so direct navigation to /users works correctly (store is populated before the check).
 */
export const adminGuard: CanActivateFn = () => {
  const authFacade = inject(AuthenticationFacade);
  const router = inject(Router);

  // Wait for the session check to finish: after a hard reload it refreshes the session over the network.
  return authFacade.checkAuthenticationCompleted$().pipe(
    switchMap(() => authFacade.canAccessUserManager$.pipe(take(1))),
    map((canAccess) => (canAccess ? true : router.createUrlTree(['/']))),
  );
};
