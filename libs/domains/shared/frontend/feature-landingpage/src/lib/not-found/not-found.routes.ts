import type { Route } from '@angular/router';
import type { CanonicalRouteData } from '@forepath/shared/frontend/util-meta';

import { SharedNotFoundPageComponent } from './not-found-page/not-found-page.component';
import { SHARED_NOT_FOUND_PAGE_DATA_KEY, type SharedNotFoundPageConfig } from './not-found-page.config';

export type CreateSharedNotFoundRouteOptions = SharedNotFoundPageConfig;

/**
 * Catch-all route of a landing: every URL without a page renders the not-found page, which answers with status 404
 * during server rendering (instead of the home page with 200). Put it last among the landing's child routes.
 */
export function createSharedNotFoundRoute(options: CreateSharedNotFoundRouteOptions): Route {
  const notFoundPage: SharedNotFoundPageConfig = { brand: options.brand };
  // No canonical, hreflang alternates or og:url: the URL has no page.
  const canonical: CanonicalRouteData = { canonical: false };

  return {
    path: '**',
    component: SharedNotFoundPageComponent,
    data: {
      ...canonical,
      [SHARED_NOT_FOUND_PAGE_DATA_KEY]: notFoundPage,
    },
  };
}
