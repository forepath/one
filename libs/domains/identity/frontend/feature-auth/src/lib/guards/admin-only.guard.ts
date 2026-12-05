import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { map, switchMap, take } from 'rxjs';

/**
 * Guard for admin-only administration routes (tenant / system settings, identity apps). Managers, who otherwise
 * share the administration UI, are redirected like regular users. Must be used after authGuard.
 *
 * Same timing as {@link adminGuard}: waits for checkAuthentication before evaluating access.
 */
export const adminOnlyGuard: CanActivateFn = () => {
  const authFacade = inject(AuthenticationFacade);
  const router = inject(Router);

  // Wait for the session check to finish: after a hard reload it refreshes the session over the network.
  return authFacade.checkAuthenticationCompleted$().pipe(
    switchMap(() => authFacade.canAccessAdminOnlyAdministration$.pipe(take(1))),
    map((canAccess) => (canAccess ? true : router.createUrlTree(['/']))),
  );
};
