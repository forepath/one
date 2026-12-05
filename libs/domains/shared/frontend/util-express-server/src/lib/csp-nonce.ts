import { randomBytes } from 'node:crypto';

/** CSP response header names (enforcing and report-only). */
export const CSP_HEADER_NAMES = ['Content-Security-Policy', 'Content-Security-Policy-Report-Only'] as const;

/** Root component element that receives `ngCspNonce` (Angular reads its CSP nonce from it). */
export const NG_CSP_NONCE_ROOT_ELEMENT = 'app-root';

/**
 * Per-response nonce slot. A global symbol (not a module-local WeakMap) so the delegating front and the separately
 * bundled locale SSR apps (`server.mjs`) share the nonce of the same Node response object.
 */
const CSP_NONCE_SLOT = Symbol.for('forepath.frontend.cspNonce');

/** 128-bit random nonce (base64), generated once per HTML response. */
export function generateCspNonce(): string {
  return randomBytes(16).toString('base64');
}

export function setCspNonce(res: object, nonce: string): void {
  Object.defineProperty(res, CSP_NONCE_SLOT, { value: nonce, configurable: true, enumerable: false, writable: true });
}

export function getCspNonce(res: object | null | undefined): string | undefined {
  if (!res || typeof res !== 'object') {
    return undefined;
  }

  const nonce = (res as Record<symbol, unknown>)[CSP_NONCE_SLOT];

  return typeof nonce === 'string' ? nonce : undefined;
}

const SCRIPT_OPEN_TAG = /<script\b([^>]*)>/gi;
const NONCE_ATTRIBUTE = /(^|\s)nonce\s*=/i;
const NG_CSP_NONCE_ATTRIBUTE = /(\sngCspNonce\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/gi;

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

/**
 * Applies a per-response CSP nonce to an HTML document:
 * - every `<script>` tag without a `nonce` gets `nonce="<nonce>"` (inline scripts, import maps, SSR event replay);
 * - Angular's `ngCspNonce` is set on the app root element (or an existing `ngCspNonce` value is replaced), so the
 *   runtime applies the nonce to the styles and scripts it adds.
 * The cached HTML never contains a nonce; this runs on every response.
 */
export function applyCspNonceToHtml(html: string, nonce: string, rootElement = NG_CSP_NONCE_ROOT_ELEMENT): string {
  const withScriptNonces = html.replace(SCRIPT_OPEN_TAG, (tag: string, attributes: string) =>
    NONCE_ATTRIBUTE.test(attributes) ? tag : `<script nonce="${nonce}"${attributes}>`,
  );

  if (/\sngCspNonce\s*=/i.test(withScriptNonces)) {
    return withScriptNonces.replace(NG_CSP_NONCE_ATTRIBUTE, (_match, prefix: string) => `${prefix}"${nonce}"`);
  }

  const rootTag = new RegExp(`<${escapeRegExpLiteral(rootElement)}(?=[\\s>/])`, 'i');

  return withScriptNonces.replace(rootTag, (tag) => `${tag} ngCspNonce="${nonce}"`);
}

/** True when a cached static file is an HTML document (prerender, SSR, SPA shell). */
export function isHtmlContentType(contentType: string | undefined): boolean {
  return (contentType ?? '').toLowerCase().startsWith('text/html');
}
