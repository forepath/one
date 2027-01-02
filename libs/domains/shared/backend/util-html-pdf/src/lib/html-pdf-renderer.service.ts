import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { chromium, type Browser } from 'playwright';

import {
  isPdfRendererRequestAllowed,
  resolvePdfRendererAllowedHosts,
  resolvePdfRendererLaunchArgs,
} from './html-pdf-policy.utils';

@Injectable()
export class HtmlPdfRendererService implements OnModuleDestroy {
  private readonly logger = new Logger(HtmlPdfRendererService.name);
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
