const DEFAULT_FRONTEND_URL = 'http://localhost:4202';

export interface FrontendUrls {
  /** For single tenants. */
  tenants: Readonly<Record<string, string>>;
  /** For all others. */
  default?: string;
  /** Only its address counts, and only when there is no default. */
  legacyReturnUrl?: string;
}

const withoutSlash = (url: string): string => url.trim().replace(/\/+$/, '');

/** `tenant=address` pairs, separated by commas. Anything else is left out. */
export function parseTenantFrontendUrls(raw: string | undefined): Readonly<Record<string, string>> {
  return Object.fromEntries(
    (raw ?? '').split(',').flatMap((pair) => {
      const separator = pair.indexOf('=');
      const tenantId = pair.slice(0, Math.max(separator, 0)).trim();
      const url = pair.slice(separator + 1).trim();

      return tenantId && url ? [[tenantId, withoutSlash(url)]] : [];
    }),
  );
}

export function resolveTenantFrontendUrl(tenantId: string, urls: FrontendUrls): string {
  const url = urls.tenants[tenantId] ?? (urls.default?.trim() ? withoutSlash(urls.default) : undefined);

  if (url) return url;

  return urls.legacyReturnUrl && URL.canParse(urls.legacyReturnUrl)
    ? new URL(urls.legacyReturnUrl).origin
    : DEFAULT_FRONTEND_URL;
}
