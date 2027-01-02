import { HTML_PDF_SETTINGS } from './constants/html-pdf.settings';

/**
 * Hosts the renderer may fetch from over HTTPS (`PDF_RENDERER_ALLOWED_HOSTS`, comma-separated; default: the Google
 * Fonts hosts; empty = no network at all). `data:` URLs (logos, QR codes, signatures) are always allowed.
 */
export function resolvePdfRendererAllowedHosts(): ReadonlySet<string> {
  return new Set(HTML_PDF_SETTINGS.values.allowedHosts.map((host) => host.toLowerCase()));
}

/**
 * Network policy of the renderer: the rendered HTML contains customer and admin text, so it must never reach internal
 * services (SSRF) or arbitrary hosts. Only `data:` URLs and HTTPS requests to the allowed hosts pass.
 */
export function isPdfRendererRequestAllowed(url: string, allowedHosts: ReadonlySet<string>): boolean {
  if (url.startsWith('data:')) {
    return true;
  }

  try {
    const parsed = new URL(url);

    return parsed.protocol === 'https:' && !parsed.port && allowedHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Chromium launch args: `--no-sandbox` unless `PDF_RENDERER_NO_SANDBOX=false` (the sandbox needs user namespaces or
 * a non-root user, which most containers lack, so it stays the default).
 */
export function resolvePdfRendererLaunchArgs(): string[] {
  const { noSandbox } = HTML_PDF_SETTINGS.values;

  return [...(noSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []), '--disable-dev-shm-usage'];
}
