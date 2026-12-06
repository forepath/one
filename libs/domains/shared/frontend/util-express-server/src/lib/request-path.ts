import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Encoded dot, slash, backslash or NUL: never needed by static asset URLs, only by traversal attempts. */
const ENCODED_TRAVERSAL_CHARACTERS = /%(2e|2f|5c|00)/i;

/**
 * Resolves a URL path (as received, e.g. Express `req.path`) to an absolute file path inside `root`.
 * Returns null for anything that could leave the root or alias another file: `..` / `.` segments, backslashes,
 * NUL bytes, encoded dots / slashes / backslashes / NUL, malformed percent-encoding, or a result outside `root`.
 * Frontend servers cannot use the backend `resolvePathWithin` helper (scope:frontend), so this is the local twin.
 */
export function resolveRequestPathWithinRoot(root: string, requestPath: string): string | null {
  if (typeof requestPath !== 'string' || requestPath.length === 0) {
    return null;
  }

  if (requestPath.includes('\\') || requestPath.includes('\0') || ENCODED_TRAVERSAL_CHARACTERS.test(requestPath)) {
    return null;
  }

  let decoded: string;

  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }

  if (decoded.includes('\\') || decoded.includes('\0')) {
    return null;
  }

  const segments = decoded.split('/').filter((segment) => segment.length > 0);

  if (segments.some((segment) => segment === '..' || segment === '.')) {
    return null;
  }

  const rootResolved = resolve(root);
  const candidate = resolve(rootResolved, ...segments);
  const relativeToRoot = relative(rootResolved, candidate);

  if (relativeToRoot === '' || isAbsolute(relativeToRoot)) {
    return null;
  }

  if (relativeToRoot === '..' || relativeToRoot.startsWith(`..${sep}`)) {
    return null;
  }

  return candidate;
}
