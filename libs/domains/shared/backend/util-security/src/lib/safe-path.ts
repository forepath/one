import { isAbsolute, relative, resolve, sep } from 'node:path';

/**
 * Resolves an untrusted relative path below `root` and returns the absolute result, or `null` when it would leave
 * `root` (via `..`, an absolute path, a NUL byte or a backslash on POSIX). Purely lexical: callers that open the file
 * must still guard against symlinks when the tree is writable by others.
 */
export function resolvePathWithin(root: string, untrusted: string): string | null {
  if (typeof untrusted !== 'string' || untrusted.includes('\0') || (sep === '/' && untrusted.includes('\\'))) {
    return null;
  }

  const base = resolve(root);
  const candidate = resolve(base, `.${untrusted.startsWith('/') ? '' : '/'}${untrusted}`);
  const rel = relative(base, candidate);

  if (rel === '') {
    return candidate;
  }

  if (rel.startsWith('..') || isAbsolute(rel)) {
    return null;
  }

  return candidate;
}
