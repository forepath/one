import type { AdminFileManagerView } from '@decabill/files-api';

export function buildFileExplorerCacheKey(
  view: AdminFileManagerView,
  viewTenantId: string | null | undefined,
  path: string,
): string {
  return `${view}|${viewTenantId ?? ''}|${path}`;
}

/** Number of folders in the path. The top folder has none. */
export function getPathDepth(path: string): number {
  return path.split('/').filter(Boolean).length;
}

export function isPathOrDescendant(candidate: string, parent: string): boolean {
  if (parent === '') return candidate !== '';

  return candidate === parent || candidate.startsWith(`${parent}/`);
}
