import { inject } from '@angular/core';
import { Router, type ActivatedRouteSnapshot, type UrlTree } from '@angular/router';

/** Route data key of the list a documents admin page shows (`documents` / `templates` / `building-blocks`). */
export const ADMIN_DOCUMENTS_SECTION_KEY = 'documentsSection';

/**
 * Old `/administration/documents?tab=templates|building-blocks` links (the former tab page) open the list pages that
 * replaced the tabs.
 */
export function adminDocumentsLegacyTabRedirect(route: ActivatedRouteSnapshot): true | UrlTree {
  const tab = route.queryParamMap.get('tab');

  return tab === 'templates' || tab === 'building-blocks'
    ? inject(Router).createUrlTree(['/administration/documents', tab])
    : true;
}
