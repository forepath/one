import { inject } from '@angular/core';
import { type ActivatedRouteSnapshot, Router, type UrlTree } from '@angular/router';

/**
 * Old `/administration/documents?tab=templates|building-blocks` links (the former tab page) open the list pages that
 * replaced the tabs.
 */
export const adminDocumentsLegacyTabRedirect = (route: ActivatedRouteSnapshot): true | UrlTree => {
  const tab = route.queryParamMap.get('tab');

  return tab === 'templates' || tab === 'building-blocks'
    ? inject(Router).createUrlTree(['/administration/documents', tab])
    : true;
};
