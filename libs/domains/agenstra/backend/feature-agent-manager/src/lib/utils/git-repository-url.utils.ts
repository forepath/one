/** Maximum accepted length of a client-supplied git repository URL. */
export const MAX_GIT_REPOSITORY_URL_LENGTH = 2048;

export type GitRepositoryScheme = 'https' | 'ssh';

export interface GitRepositoryOrigin {
  scheme: GitRepositoryScheme;
  /** Lower-cased host name (no brackets for IPv6). */
  host: string;
  /** Explicit or default port (443 for https, 22 for ssh). */
  port: number;
}

const HOST_PATTERN = /^[A-Za-z0-9.-]+$|^\[[0-9A-Fa-f:.]+\]$/;
const SSH_USER_PATTERN = /^[A-Za-z0-9._-]+$/;
const SCP_LIKE_PATTERN = /^([A-Za-z0-9._-]+)@([A-Za-z0-9.-]+):(.+)$/;

function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function isSafeRepositoryPath(path: string): boolean {
  return path.length > 0 && !path.startsWith('-') && !/[\s\0]/.test(path);
}

/**
 * Parses a repository URL accepted from API clients: `https://host/path`, `ssh://[user@]host[:port]/path` or the
 * scp-like `user@host:path`. Rejects whitespace / control characters, embedded passwords or tokens (HTTPS userinfo,
 * `ssh://user:secret@`), option-like hosts or paths and every other scheme (`http`, `file`, `ext::` …).
 *
 * @returns the origin (scheme, host, port) or `null` when the URL is not acceptable
 */
export function parseGitRepositoryOrigin(rawUrl: unknown): GitRepositoryOrigin | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const url = rawUrl.trim();

  // eslint-disable-next-line no-control-regex
  if (!url || url.length > MAX_GIT_REPOSITORY_URL_LENGTH || /[\s\x00-\x1f\x7f]/.test(url)) {
    return null;
  }

  const scpLike = url.match(SCP_LIKE_PATTERN);

  if (scpLike && !url.includes('://')) {
    const [, user, host, path] = scpLike;

    if (!SSH_USER_PATTERN.test(user) || !HOST_PATTERN.test(host) || host.startsWith('-')) {
      return null;
    }

    if (!isSafeRepositoryPath(path)) {
      return null;
    }

    return { scheme: 'ssh', host: host.toLowerCase(), port: 22 };
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const scheme = parsed.protocol === 'https:' ? 'https' : parsed.protocol === 'ssh:' ? 'ssh' : null;

  if (!scheme || !parsed.hostname || !HOST_PATTERN.test(parsed.hostname) || parsed.hostname.startsWith('-')) {
    return null;
  }

  // No embedded credentials: HTTPS must not carry userinfo at all; SSH may name the login user, never a secret.
  if (parsed.password || (scheme === 'https' && parsed.username)) {
    return null;
  }

  if (parsed.username && !SSH_USER_PATTERN.test(decodeURIComponent(parsed.username))) {
    return null;
  }

  if (!isSafeRepositoryPath(parsed.pathname.replace(/^\/+/, ''))) {
    return null;
  }

  return {
    scheme,
    host: stripBrackets(parsed.hostname).toLowerCase(),
    port: parsed.port ? Number(parsed.port) : scheme === 'https' ? 443 : 22,
  };
}

/** Whether two repository URLs share scheme, host and port (both must be acceptable URLs). */
export function isSameGitRepositoryOrigin(a: string | undefined, b: string | undefined): boolean {
  const left = parseGitRepositoryOrigin(a);
  const right = parseGitRepositoryOrigin(b);

  if (!left || !right) {
    return false;
  }

  return left.scheme === right.scheme && left.host === right.host && left.port === right.port;
}
