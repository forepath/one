import { execFile } from 'node:child_process';
import { resolve, sep } from 'node:path';

import { Browser } from './browser.mjs';
import { checkEnvironment } from './environment.mjs';
import { Journal } from './journal.mjs';
import { compareRecordings, toText } from './recording.mjs';
import { Sessions } from './sessions.mjs';
import { State } from './state.mjs';

const NAME = /^[\w.-]+$/;
const CASE_TIMEOUT_MS = 30 * 60_000;
const MAX_OUTPUT = 20_000_000;

/** Everything in one place, for the command line, the MCP server and the cases. */
export class E2e {
  constructor(folder, { sessions, browser } = {}) {
    this.state = new State(folder);
    this.journal = new Journal(this.state);
    this.sessions = sessions ?? new Sessions(this.state, this.journal);
    this.browser = browser ?? new Browser(this.sessions);
  }

  async check(product) {
    return await checkEnvironment(product);
  }

  async user(options) {
    const { name, email, product, role, tenant } =
      await this.sessions.create(options);

    return { name, email, product, role, tenant };
  }

  async request(name, method, path, body) {
    const { status, body: answer } = await this.sessions
      .api(await this.sessions.use(name))
      .call(method, path, body);

    return { status, body: answer };
  }

  /** Creates test data and remembers to delete it. `remove` is the path to delete, if it is not `<path>/<id>`. */
  async create(name, path, body, remove) {
    const { body: entry } = await this.request(name, 'POST', path, body);

    this.journal.add({
      kind: 'entry',
      session: name,
      path: remove ?? `${path}/${entry.id}`,
    });

    return entry;
  }

  /** What a page shows, as text and as a picture, and what went wrong meanwhile. */
  async page(name, path, { language, picture } = {}) {
    const { page, problems, close } = await this.browser.open(name, {
      language,
    });

    try {
      await this.browser.visit(page, path);

      const file =
        picture ??
        this.state.path(
          'pictures',
          `${path.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}.png`,
        );

      return {
        url: page.url(),
        title: await page.title(),
        text: await page.locator('body').ariaSnapshot(),
        picture: await this.browser.shoot(page, file),
        problems,
      };
    } finally {
      await close();
    }
  }

  /** Stores API answers and pages under a label. `targets` are like `GET /offers` or `/offers` for a page. */
  async record(label, name, targets, { language } = {}) {
    this.assertName(label);

    const texts = {};

    for (const target of targets) {
      const [method, path] = target.startsWith('/')
        ? [null, target]
        : target.split(' ');

      if (method && method !== 'GET')
        throw new Error(`Only GET can be recorded, not ${target}`);

      try {
        if (method) {
          texts[target] = toText((await this.request(name, method, path)).body);
        } else {
          const picture = this.state.path(
            'recordings',
            label,
            `${path.replace(/\W+/g, '-').slice(1) || 'home'}.png`,
          );
          const { text, problems } = await this.page(name, path, {
            language,
            picture,
          });

          texts[target] = toText([text, ...problems].join('\n'));
        }
      } catch (error) {
        texts[target] = `FAILED ${error.message}`;
      }
    }

    this.state.write(`recordings/${label}.json`, {
      ...this.state.read(`recordings/${label}.json`, {}),
      ...texts,
    });

    return {
      label,
      recorded: targets.length,
      failed: Object.keys(texts).filter((key) =>
        texts[key].startsWith('FAILED'),
      ),
    };
  }

  async compare(before, after) {
    const read = (label) => {
      this.assertName(label);

      const recording = this.state.read(`recordings/${label}.json`);

      if (!recording) throw new Error(`There is no recording "${label}"`);

      return recording;
    };
    const [old, current] = [read(before), read(after)];
    const differences = compareRecordings(old, current);
    const pages = Object.keys(old).filter(
      (target) => target.startsWith('/') && target in current,
    );
    const pictures = [];

    for (const path of pages) {
      const files = [before, after].map((label) =>
        this.state.path(
          'recordings',
          label,
          `${path.replace(/\W+/g, '-').slice(1) || 'home'}.png`,
        ),
      );
      const share = await this.browser
        .comparePictures(...files)
        .catch(() => null);

      if (share !== 0)
        pictures.push({
          path,
          differentPixels:
            share === null ? 'no picture' : `${(share * 100).toFixed(2)} %`,
        });
    }

    return { differences, pictures };
  }

  /** Runs a case from the folder that Git ignores, in its own process. */
  async run(file) {
    const cases = this.state.path('cases');
    const path = resolve(cases, file);

    if (!path.startsWith(`${cases}${sep}`)) {
      throw new Error(
        `Cases are in ${cases}, because they are never stored in Git`,
      );
    }

    const startedAt = Date.now();

    return await new Promise((done) => {
      execFile(
        process.execPath,
        [path],
        { timeout: CASE_TIMEOUT_MS, maxBuffer: MAX_OUTPUT },
        (error, stdout, stderr) =>
          done({
            passed: !error,
            output: stdout,
            ...(error ? { error: stderr || error.message } : {}),
            seconds: (Date.now() - startedAt) / 1000,
          }),
      );
    });
  }

  async cleanUp() {
    const failed = await this.journal.cleanUp(async (entry) => {
      if (entry.kind === 'user') return await this.sessions.remove(entry);

      try {
        await this.request(entry.session, 'DELETE', entry.path);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    });

    return { left: failed };
  }

  async stop() {
    await this.browser.stop();
  }

  assertName(name) {
    if (!NAME.test(name) || name.startsWith('.'))
      throw new Error(`"${name}" is not a name`);
  }
}
