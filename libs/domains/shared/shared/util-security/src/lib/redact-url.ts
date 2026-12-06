export const REDACTED_VALUE = 'REDACTED';

/**
 * Replaces the value of every query parameter (and any userinfo) of a URL with {@link REDACTED_VALUE}, keeping
 * the parameter names for debugging. Works for absolute URLs and for paths with a query (`/a?b=c`).
 * Returns the input unchanged when it has neither query nor credentials.
 */
export function redactUrl(url: string): string {
  if (!url) {
    return url;
  }

  const hashIndex = url.indexOf('#');
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf('?');
  let base = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '';

  base = base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, `$1${REDACTED_VALUE}@`);

  if (!query) {
    return base;
  }

  const redactedQuery = query
    .split('&')
    .filter((part) => part.length > 0)
    .map((part) => {
      const eq = part.indexOf('=');

      return eq >= 0 ? `${part.slice(0, eq)}=${REDACTED_VALUE}` : part;
    })
    .join('&');

  return `${base}?${redactedQuery}`;
}

/** Redacts only the query part of a raw query string (`a=1&b=2`, without `?`). */
export function redactQueryString(query: string): string {
  return redactUrl(`?${query}`).slice(1);
}
