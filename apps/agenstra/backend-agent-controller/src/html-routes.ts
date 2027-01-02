import { browserPage } from '@forepath/agenstra/backend/util-contributor-host';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { RequestMethod } from '@nestjs/common';
import type { RouteInfo } from '@nestjs/common/interfaces';

const listPaths = (registrations: RegistrationSet): string[] =>
  registrations.contributions(browserPage).map(({ value: { path } }) => path);

/** Pages of contributors get the Content-Security-Policy for HTML instead of `default-src 'none'` of the API. */
export function getHtmlPathPatterns(registrations: RegistrationSet): RegExp[] {
  return listPaths(registrations).map((path) => new RegExp(`^/${path.replace(/:[^/]+/g, '[^/]+')}/?$`));
}

/** They are also outside of `/api`, because other websites send browsers there. */
export function getBrowserPageGlobalPrefixExcludes(registrations: RegistrationSet): RouteInfo[] {
  return listPaths(registrations).map((path) => ({ path, method: RequestMethod.GET }));
}
