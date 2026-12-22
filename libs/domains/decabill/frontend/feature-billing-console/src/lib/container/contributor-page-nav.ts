import type { ContributorNavItem } from '../contributors/contributor-ui.types';

/** Pages of add-on navigation entries: `/addons/<id>…` (customer) and `/administration/extensions/<id>…` (admin). */
export function isContributorPageUrl(url: string): boolean {
  return url.startsWith('/addons/') || url.startsWith('/administration/extensions/');
}

/**
 * Items of the admin "Extensions" area: the static contributor items first, then the add-on entries (an entry whose
 * link a static item already uses is skipped). Empty when neither exists, so the area disappears.
 */
export function extensionsNavItems(
  staticItems: readonly ContributorNavItem[],
  addonItems: readonly ContributorNavItem[],
): ContributorNavItem[] {
  const links = new Set(staticItems.map((item) => item.routerLink.join('/')));

  return [...staticItems, ...addonItems.filter((item) => !links.has(item.routerLink.join('/')))];
}
