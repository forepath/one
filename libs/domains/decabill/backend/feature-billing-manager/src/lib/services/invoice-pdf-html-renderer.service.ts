import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { chromium, type Browser } from 'playwright';

/** Hosts the document templates load web fonts from (Google Fonts stylesheet + font files). */
export const DEFAULT_PDF_RENDERER_ALLOWED_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'] as const;

/**
 * Hosts the renderer may fetch from over HTTPS (`PDF_RENDERER_ALLOWED_HOSTS`, comma-separated; default: the Google
 * Fonts hosts; empty = no network at all). `data:` URLs (logos, QR codes, signatures) are always allowed.
 */
export function resolvePdfRendererAllowedHosts(env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> {
  const raw = env['PDF_RENDERER_ALLOWED_HOSTS'];
  const hosts = raw === undefined ? [...DEFAULT_PDF_RENDERER_ALLOWED_HOSTS] : raw.split(',');

  return new Set(hosts.map((host) => host.trim().toLowerCase()).filter(Boolean));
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
export function resolvePdfRendererLaunchArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const noSandbox = env['PDF_RENDERER_NO_SANDBOX'] !== 'false';

  return [...(noSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []), '--disable-dev-shm-usage'];
}

@Injectable()
export class InvoicePdfHtmlRendererService implements OnModuleDestroy {
  private readonly logger = new Logger(InvoicePdfHtmlRendererService.name);
  private readonly allowedHosts = resolvePdfRendererAllowedHosts();
  private browserPromise: Promise<Browser> | null = null;

  /**
   * Renders HTML to PDF: A4 with 12 mm margins, or (`cssPageSize`) the page size and margins of the document's
   * own `@page` rule (labels). JavaScript is disabled (the templates are static HTML / CSS) and every request except
   * `data:` URLs and the allowed font hosts is aborted.
   */
  async renderHtmlToPdf(html: string, options: { cssPageSize?: boolean } = {}): Promise<Uint8Array> {
    const browser = await this.getBrowser();
    const context = await browser.newContext({ javaScriptEnabled: false });

    try {
      const page = await context.newPage();

      await page.route('**/*', async (route) => {
        const url = route.request().url();

        if (isPdfRendererRequestAllowed(url, this.allowedHosts)) {
          await route.continue();

          return;
        }

        this.logger.warn(`Blocked PDF renderer request to ${url.slice(0, 200)}`);
        await route.abort('blockedbyclient');
      });
      await page.setContent(html, { waitUntil: 'networkidle' });

      const pdfBuffer = await page.pdf(
        options.cssPageSize
          ? { preferCSSPageSize: true, printBackground: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } }
          : {
              format: 'A4',
              printBackground: true,
              margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
            },
      );

      return new Uint8Array(pdfBuffer);
    } finally {
      await context.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.browserPromise) {
      return;
    }

    try {
      const browser = await this.browserPromise;

      await browser.close();
    } catch (error) {
      this.logger.warn('Failed to close Playwright browser on shutdown', error);
    } finally {
      this.browserPromise = null;
    }
  }

  private getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      this.browserPromise = chromium.launch({
        headless: true,
        args: resolvePdfRendererLaunchArgs(),
      });
    }

    return this.browserPromise;
  }
}
