import type {
  AccountNavigationEntry,
  AdminNavGroup,
  ConsoleNavItem,
  NavigationEntry,
  NavigationPart,
  NavigationViewer,
  QuickSearchNavEntry,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  fpcSidebarNavEntries,
  type FpcSidebarNavEntry,
  fpcSidebarNavLinkActive,
} from '@forepath/shared/frontend/ui-components';

export type AdminSidebarEntry = FpcSidebarNavEntry<ConsoleNavItem>;

/** What somebody may see, in its order. */
export function pickVisible<T extends NavigationEntry>(entries: readonly T[], viewer: NavigationViewer): T[] {
  return entries
    .filter(({ isVisible }) => isVisible?.(viewer) ?? true)
    .sort((first, second) => first.position - second.position);
}

export function buildCustomerItems(parts: readonly NavigationPart[], viewer: NavigationViewer): ConsoleNavItem[] {
  return pickVisible(
    parts.flatMap(({ customer = [] }) => customer),
    viewer,
  ).map(({ item }) => item);
}

export function buildAccountEntries(
  parts: readonly NavigationPart[],
  viewer: NavigationViewer,
): AccountNavigationEntry[] {
  return pickVisible(
    parts.flatMap(({ account = [] }) => account),
    viewer,
  );
}

/** Groups without a page disappear. The pages of contributors are in the group `extensions`, each link once. */
export function buildAdminEntries(
  groups: readonly AdminNavGroup[],
  parts: readonly NavigationPart[],
  contributorItems: readonly ConsoleNavItem[],
  viewer: NavigationViewer,
): AdminSidebarEntry[] {
  const entries = pickVisible(
    parts.flatMap(({ admin = [] }) => admin),
    viewer,
  );
  const extensions = new Map<string, ConsoleNavItem>();

  for (const item of contributorItems) {
    const link = item.routerLink.join('/');

    if (!extensions.has(link)) extensions.set(link, item);
  }

  return fpcSidebarNavEntries(
    groups.map((group) => ({
      ...group,
      items: [
        ...entries.filter((entry) => entry.group === group.key).map(({ item }) => item),
        ...(group.key === 'extensions' ? extensions.values() : []),
      ],
    })),
  );
}

/** The quick search shows the group next to the page. */
export function toSearchEntries(entries: readonly AdminSidebarEntry[]): QuickSearchNavEntry[] {
  return entries.flatMap((entry) =>
    entry.kind === 'item'
      ? [{ item: entry.item }]
      : entry.group.items.map((item) => ({ item, group: entry.group.label })),
  );
}

/** Whether a page of the item is open. Pages in `inactivePaths` have an item of their own. */
export function isNavItemActive(item: Pick<ConsoleNavItem, 'activePaths' | 'inactivePaths'>, url: string): boolean {
  return (
    fpcSidebarNavLinkActive(item, url) &&
    !(item.inactivePaths ?? []).some((path) => fpcSidebarNavLinkActive({ activePaths: [path] }, url))
  );
}
