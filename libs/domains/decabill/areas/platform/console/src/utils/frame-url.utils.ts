import {
  isAppsAdminUrl,
  isContributorPageUrl,
  isMcpAdminUrl,
  isPackagesUrl,
  isQueuesUrl,
} from '@forepath/decabill/frontend/util-contributor-host';

const PARTS_WITH_SIDEBAR = [
  '/dashboard',
  '/subscriptions',
  '/orders',
  '/promotions',
  '/offers',
  '/invoices',
  '/projects',
  '/administration',
  '/users',
  '/webhooks',
  '/updates',
  '/settings/tokens',
  '/settings/apps',
  '/settings/security',
];

/** Pages with the sidebar: all but those for signing in and public ones. */
export function hasSidebar(url: string): boolean {
  return (
    PARTS_WITH_SIDEBAR.some((part) => url.includes(part)) ||
    url.startsWith('/documents') ||
    url.startsWith('/cloud-accounts') ||
    isPackagesUrl(url) ||
    isQueuesUrl(url) ||
    isAppsAdminUrl(url) ||
    isMcpAdminUrl(url) ||
    isContributorPageUrl(url)
  );
}

/** The page that shows the whole cart. */
export function isCheckoutUrl(url: string): boolean {
  return /\/orders\/checkout\/?$/.test(url.split(/[?#]/)[0] ?? '');
}
