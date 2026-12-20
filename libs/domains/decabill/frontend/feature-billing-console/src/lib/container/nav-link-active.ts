import { fpcSidebarNavLinkActive } from '@forepath/shared/frontend/ui-components';

import type { ContributorNavItem } from '../contributors/contributor-ui.types';

/**
 * Whether an admin link is active on the URL: on one of its `activePaths` (or below) but not on one of its
 * `inactivePaths` (pages below it that have their own item, e.g. Documents vs. Templates).
 */
export function contributorNavLinkActive(
  item: Pick<ContributorNavItem, 'activePaths' | 'inactivePaths'>,
  url: string,
): boolean {
  if (!fpcSidebarNavLinkActive(item, url)) return false;

  return !(item.inactivePaths ?? []).some((path) => fpcSidebarNavLinkActive({ activePaths: [path] }, url));
}
