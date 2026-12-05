/**
 * Parses a `Cookie` request header into a name → value map (first occurrence wins, values URI-decoded). The map has
 * no prototype, so client-chosen names such as `__proto__` or `constructor` are plain entries.
 */
export function parseCookieHeader(header: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(header) ? header.join('; ') : header;
  // Collected in a Map and returned as a null-prototype object: client-chosen names never touch a prototype.
  const cookies = new Map<string, string>();

  if (!raw) {
    return toNullPrototypeRecord(cookies);
  }

  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');

    if (eq <= 0) {
      continue;
    }

    const name = part.slice(0, eq).trim();

    if (!name || cookies.has(name)) {
      continue;
    }

    let value = part.slice(eq + 1).trim();

    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }

    try {
      cookies.set(name, decodeURIComponent(value));
    } catch {
      cookies.set(name, value);
    }
  }

  return toNullPrototypeRecord(cookies);
}

function toNullPrototypeRecord(entries: Map<string, string>): Record<string, string> {
  return Object.setPrototypeOf(Object.fromEntries(entries), null) as Record<string, string>;
}

export type CookieSameSite = 'Strict' | 'Lax' | 'None';

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: CookieSameSite;
  path?: string;
  /** Lifetime in seconds; `0` expires the cookie immediately. Omit for a session cookie. */
  maxAgeSeconds?: number;
}

const COOKIE_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/**
 * Serializes a `Set-Cookie` header value. Enforces the `__Host-` prefix rules (Secure, `Path=/`, no Domain) and that
 * `SameSite=None` is always `Secure`, so a misconfiguration fails loudly instead of producing a cookie browsers drop.
 */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  if (!COOKIE_NAME_PATTERN.test(name)) {
    throw new Error(`Invalid cookie name: ${name}`);
  }

  const path = options.path ?? '/';

  if (name.startsWith('__Host-') && (!options.secure || path !== '/')) {
    throw new Error(`${name}: __Host- cookies must be Secure with Path=/`);
  }

  if (options.sameSite === 'None' && !options.secure) {
    throw new Error(`${name}: SameSite=None requires Secure`);
  }

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`];

  if (options.maxAgeSeconds !== undefined) {
    const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds));

    parts.push(`Max-Age=${maxAge}`);
    parts.push(`Expires=${new Date(Date.now() + maxAge * 1000).toUTCString()}`);
  }

  if (options.httpOnly) {
    parts.push('HttpOnly');
  }

  if (options.secure) {
    parts.push('Secure');
  }

  if (options.sameSite) {
    parts.push(`SameSite=${options.sameSite}`);
  }

  return parts.join('; ');
}

/** Appends a `Set-Cookie` header without dropping cookies other code already set on the response. */
export function appendSetCookie(
  res: { getHeader(name: string): unknown; setHeader(name: string, value: string | string[]): unknown },
  cookie: string,
): void {
  const existing = res.getHeader('Set-Cookie');
  const list = Array.isArray(existing) ? existing.map(String) : existing ? [String(existing)] : [];

  res.setHeader('Set-Cookie', [...list, cookie]);
}
