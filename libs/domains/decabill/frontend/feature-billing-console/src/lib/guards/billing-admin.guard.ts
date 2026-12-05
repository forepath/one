import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { map, switchMap, take } from 'rxjs';

/**
 * Guard that protects billing administration routes (e.g. service types, service plans).
 * Redirects to billing overview if the user does not have admin access.
 */
export const billingAdminGuard: CanActivateFn = () => {
  const authFacade = inject(AuthenticationFacade);
  const router = inject(Router);

  // Wait for the session check to finish: after a hard reload it refreshes the session over the network.
  return authFacade.checkAuthenticationCompleted$().pipe(
    switchMap(() => authFacade.canAccessBillingAdministration$.pipe(take(1))),
    map((canAccess) => (canAccess ? true : router.createUrlTree(['/']))),
  );
};
