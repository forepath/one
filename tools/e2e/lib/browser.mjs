import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { chromium } from 'playwright';

import { assertAllowed } from './address.mjs';
import { productOf } from './products.mjs';

const COOKIE = '__Host-fp_session';
const CSRF_STORAGE_KEY = 'fp-session-csrf';
const LOADING = '[aria-busy="true"], .spinner-border, fpc-spinner';
const SIZE = { width: 1440, height: 900 };

/** Opens pages of a console with a session of the API, so that nobody has to sign in again. */
export class Browser {
  constructor(sessions) {
    this.sessions = sessions;
  }

  async open(name, { language = 'en', size = SIZE } = {}) {
    const session = await this.sessions.use(name);
    const { console, api } = productOf(session.product);

    this.browser ??= await chromium.launch();
    const context = await this.browser.newContext({
      baseURL: assertAllowed(console),
      viewport: size,
      locale: language,
      reducedMotion: 'reduce',
    });

    await context.addCookies([
      {
        name: COOKIE,
        value: session.cookie,
        domain: new URL(api).hostname,
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'Strict',
      },
    ]);
    await context.addInitScript(
      ([key, csrf]) =>
        localStorage.getItem(key) ?? localStorage.setItem(key, csrf),
      [CSRF_STORAGE_KEY, session.csrf],
    );

    const page = await context.newPage();
    const problems = [];

    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    page.on(
      'console',
      (message) =>
        message.type() === 'error' &&
        problems.push(`console: ${message.text()}`),
    );
    page.on(
      'response',
      (response) =>
        response.status() >= 500 &&
        problems.push(`${response.status()} ${response.url()}`),
    );

    return { page, problems, close: () => this.close(name, context, page) };
  }

  /** Goes to a page and waits until it shows its contents. */
  async visit(page, path) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await page
      .waitForLoadState('networkidle', { timeout: 15_000 })
      .catch(() => undefined);
    await page
      .waitForFunction(
        (selector) => !document.querySelector(selector),
        LOADING,
        { timeout: 10_000 },
      )
      .catch(() => undefined);
  }

  async shoot(page, file) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      await page.screenshot({ fullPage: true, animations: 'disabled' }),
    );

    return file;
  }

  /** Share of the pixels that differ. 1 if the pictures have another size. */
  async comparePictures(before, after) {
    this.browser ??= await chromium.launch();
    const page = await this.browser.newPage();

    try {
      return await page.evaluate(
        async (pictures) => {
          const [left, right] = await Promise.all(
            pictures.map(async (data) => {
              const bitmap = await createImageBitmap(
                await (await fetch(`data:image/png;base64,${data}`)).blob(),
              );
              const canvas = new OffscreenCanvas(
                bitmap.width,
                bitmap.height,
              ).getContext('2d');

              canvas.drawImage(bitmap, 0, 0);

              return canvas.getImageData(0, 0, bitmap.width, bitmap.height);
            }),
          );

          if (left.width !== right.width || left.height !== right.height)
            return 1;

          let different = 0;

          for (let index = 0; index < left.data.length; index += 4) {
            if (
              [0, 1, 2].some(
                (color) =>
                  Math.abs(
                    left.data[index + color] - right.data[index + color],
                  ) > 8,
              )
            )
              different += 1;
          }

          return different / (left.data.length / 4);
        },
        [before, after].map((file) => readFileSync(file).toString('base64')),
      );
    } finally {
      await page.close();
    }
  }

  async stop() {
    await this.browser?.close();
    this.browser = undefined;
  }

  async close(name, context, page) {
    const cookie = (await context.cookies()).find(
      (entry) => entry.name === COOKIE,
    )?.value;
    const csrf = await page
      .evaluate((key) => localStorage.getItem(key), CSRF_STORAGE_KEY)
      .catch(() => null);

    if (cookie && csrf) this.sessions.updateFromBrowser(name, { cookie, csrf });

    await context.close();
  }
}
