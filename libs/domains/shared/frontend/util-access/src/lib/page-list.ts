import type { Route, Routes } from '@angular/router';

function nameOf(guard: unknown): string {
  if (typeof guard !== 'function') return String(guard);

  // A factory such as `roleHomeGuard(...)` returns a function without a name
  return guard.name || 'configured guard';
}

async function describePage(route: Route, parentPath: string, parentGuards: string[]): Promise<string[]> {
  const path = [parentPath, route.path].filter(Boolean).join('/');
  const guards = [...parentGuards, ...[...(route.canMatch ?? []), ...(route.canActivate ?? [])].map(nameOf)];
  const inherited = [...guards, ...(route.canActivateChild ?? []).map(nameOf)];
  const children = [...(route.children ?? []), ...(await loadChildren(route))];
  const isPage = route.component || route.loadComponent;
  const goesTo =
    route.redirectTo === undefined ? undefined : typeof route.redirectTo === 'string' ? route.redirectTo : '…';
  const own =
    isPage || goesTo !== undefined || children.length === 0
      ? [
          `/${path}: ${[...new Set(guards)].join(' + ') || 'open'}${goesTo === undefined ? '' : ` -> /${goesTo.replace(/^\//, '')}`}`,
        ]
      : [];
  const nested = await Promise.all(children.map((child) => describePage(child, path, inherited)));

  return [...own, ...nested.flat()];
}

async function loadChildren(route: Route): Promise<Routes> {
  const loaded = (await route.loadChildren?.()) as Routes | { default: Routes } | undefined;

  return loaded === undefined ? [] : Array.isArray(loaded) ? loaded : loaded.default;
}

/**
 * One line per page with the guards that protect it, including those of its parents. The test of a console compares them
 * with a stored list, so that a page that loses its guard or its address shows up. The guards only keep pages tidy: what
 * somebody may see is decided by the API.
 */
export async function describePages(routes: Routes): Promise<string[]> {
  const pages = await Promise.all(routes.map((route) => describePage(route, '', [])));

  return [...new Set(pages.flat())].sort();
}
