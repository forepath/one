import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { ContributorNavigationFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { combineLatest, filter, map, switchMap, take } from 'rxjs';

import { CONTRIBUTOR_PAGE_AREA_DATA_KEY, CONTRIBUTOR_PAGE_ID_DATA_KEY } from '../contributors/contributor-ui.registry';

/**
 * Add-on pages (`/addons/<id>`, `/administration/extensions/<id>`) open only while the backend lists their navigation entry for
 * the user; otherwise the user lands on the home of the area. Refreshes the entries first (an add-on may just have
 * been ordered or removed).
 */
export const contributorPageGuard: CanActivateFn = (route) => {
  const facade = inject(ContributorNavigationFacade);
  const router = inject(Router);
  const id = route.data?.[CONTRIBUTOR_PAGE_ID_DATA_KEY] as string | undefined;
  const area = route.data?.[CONTRIBUTOR_PAGE_AREA_DATA_KEY] === 'admin' ? 'admin' : 'customer';
  const fallback = router.createUrlTree([area === 'admin' ? '/administration' : '/dashboard']);

  if (!id) {
    return fallback;
  }

  facade.load();

  return combineLatest([facade.loaded$, facade.loading$]).pipe(
    filter(([loaded, loading]) => loaded && !loading),
    take(1),
    switchMap(() => facade.hasEntry$(area, id).pipe(take(1))),
    map((visible) => (visible ? true : fallback)),
  );
};
