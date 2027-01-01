import type { Route } from '@angular/router';

import { consoleModeOfUrl, type ConsoleMode } from '../container/console-mode';
import type { ContributorNavItem } from '../contributors/contributor-ui.types';

import { QUICK_SEARCH_PARAMETER_PAGES, type QuickSearchPageText } from './quick-search-page-texts';
import { containsAllWords, normalizeSearchText, searchWords } from './quick-search-text';

/** A navigation entry the user sees, with the name of the area it is in. */
export interface QuickSearchNavEntry {
  item: ContributorNavItem;
  group?: string;
}

export interface QuickSearchPage {
  path: string;
  label: string;
  /** Where the page is: its area, or the page a tab belongs to. */
  hint: string | null;
  icon: string;
  area: ConsoleMode | 'shared';
  /** Everything the page is found by besides its label. */
  terms: string[];
}

export interface QuickSearchRoutePage {
  path: string;
  title: string;
}

/**
 * Pages with a fixed address and a title. Routes behind a guard that is not in `openGuards` are left out with
 * everything below them, so an unknown restriction hides a page instead of offering it.
 */
export function collectRoutePages(
  routes: readonly Route[],
  openGuards: ReadonlySet<unknown>,
  titleOf: (route: Route) => string | null,
  parent = '',
): QuickSearchRoutePage[] {
  return routes.flatMap((route) => {
    const segment = route.path ?? '';

    if (segment.includes(':') || segment.includes('*') || route.redirectTo !== undefined) return [];

    if ((route.canActivate ?? []).some((guard) => !openGuards.has(guard))) return [];

    const path = segment ? `${parent}/${segment}` : parent;
    const title = path && (route.component || route.loadComponent) ? titleOf(route) : null;

    return [...(title ? [{ path, title }] : []), ...collectRoutePages(route.children ?? [], openGuards, titleOf, path)];
  });
}

const isBelow = (path: string, parent: string): boolean => path === parent || path.startsWith(`${parent}/`);

/** The navigation entry a page belongs to: the one with the longest matching path. */
function ownerOf(path: string, entries: readonly QuickSearchNavEntry[]): QuickSearchNavEntry | null {
  let owner: QuickSearchNavEntry | null = null;
  let length = 0;

  for (const entry of entries) {
    for (const active of entry.item.activePaths) {
      if (active.length > length && isBelow(path, active)) {
        owner = entry;
        length = active.length;
      }
    }
  }

  return owner;
}

/**
 * All pages the quick search offers: the navigation entries the user sees and the pages below them. There is no list of
 * its own: what is not in the navigation (or below an entry of it) is not offered.
 */
export function buildQuickSearchPages(
  entries: readonly QuickSearchNavEntry[],
  routePages: readonly QuickSearchRoutePage[],
  texts: Readonly<Record<string, QuickSearchPageText>>,
): QuickSearchPage[] {
  const pages = new Map<string, QuickSearchPage>();
  const add = (page: Omit<QuickSearchPage, 'area'>): void => {
    if (!pages.has(page.path)) pages.set(page.path, { ...page, area: consoleModeOfUrl(page.path) });
  };

  for (const { item, group } of entries) {
    const path = item.routerLink.join('/');

    add({
      path,
      label: item.label,
      hint: group && group !== item.label ? group : null,
      icon: item.icon.replace(/^bi-/, ''),
      terms: [item.title, group ?? '', texts[path]?.keywords ?? ''],
    });
  }

  const parameterPages = QUICK_SEARCH_PARAMETER_PAGES.map((path) => ({ path, title: '' }));

  for (const { path, title } of [...routePages, ...parameterPages]) {
    const owner = ownerOf(path, entries);
    const label = texts[path]?.label ?? title;

    // Tabs without a name of their own carry the title of their page.
    if (!owner || !label || (!texts[path]?.label && (label === owner.item.label || label === owner.item.title)))
      continue;

    add({
      path,
      label,
      hint: owner.item.label,
      icon: owner.item.icon.replace(/^bi-/, ''),
      terms: [owner.group ?? '', texts[path]?.keywords ?? ''],
    });
  }

  return [...pages.values()];
}

/** Pages that contain every word; names first, then the pages of the shown console mode. */
export function searchPages(
  pages: readonly QuickSearchPage[],
  query: string,
  mode: ConsoleMode,
  limit: number,
): QuickSearchPage[] {
  const words = searchWords(query);

  if (words.length === 0) return [];

  const text = words.join(' ');
  const rank = (page: QuickSearchPage): number => {
    const label = normalizeSearchText(page.label);

    if (label.startsWith(text)) return 0;

    return containsAllWords([label], words) ? 1 : 2;
  };

  return pages
    .filter((page) => containsAllWords([page.label, page.hint, ...page.terms], words))
    .map((page, position) => ({
      page,
      order: [rank(page), page.area === mode || page.area === 'shared' ? 0 : 1, position],
    }))
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2])
    .slice(0, limit)
    .map(({ page }) => page);
}
