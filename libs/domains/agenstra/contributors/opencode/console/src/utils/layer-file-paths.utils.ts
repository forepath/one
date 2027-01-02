import { joinFileTreePath } from '@forepath/agenstra/frontend/util-file-tree';

/** Path of an entry below a directory. `.` is the top of the files and `/` the one of absolute paths. */
export function joinLayerFilePath(parent: string, name: string): string {
  if (!parent || parent === '.' || parent === './') return name;

  return parent === '/' ? `/${name}` : joinFileTreePath(parent, name);
}

/** The directory of an entry, or `null` at the top. */
export function findParentDirectory(path: string): string | null {
  const isAbsolute = path.startsWith('/');
  const parts = path.split('/').filter((part) => part.length > 0);

  if (parts.length <= 1) return isAbsolute ? '/' : null;

  const parent = parts.slice(0, -1).join('/');

  return isAbsolute ? `/${parent}` : parent;
}

/** Whether the last part of a path has an ending, for entries that cannot be read. */
export function looksLikeFile(path: string): boolean {
  return /\.[A-Za-z0-9]+$/.test(path.split('/').pop() ?? '');
}

export function isSameOrBelow(path: string, parent: string): boolean {
  return path === parent || path.startsWith(`${parent}/`);
}
