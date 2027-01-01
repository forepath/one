import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { formatAccessList } from './access-list';
import type { LiveConnectionInfo, RouteAccess } from './access.types';

/**
 * For the test of an application: the stored access list and the one of today, as lines. With `UPDATE_ACCESS_LIST=true`
 * the stored one is written first, but never in the pipeline.
 */
export function compareAccessList(
  file: string,
  { routes, live }: { routes: RouteAccess[]; live: LiveConnectionInfo[] },
  { CI, UPDATE_ACCESS_LIST }: NodeJS.ProcessEnv,
): { stored: string[]; current: string[] } {
  const current = formatAccessList(routes, live);

  if (UPDATE_ACCESS_LIST === 'true' && !CI) writeFileSync(file, current);

  return { stored: existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [], current: current.split('\n') };
}
