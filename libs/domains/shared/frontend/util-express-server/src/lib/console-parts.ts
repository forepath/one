import { createHash } from 'node:crypto';

import { CONTRIBUTOR_SIGNING_KEYS } from '@forepath/shared/shared/util-release-keys';
import {
  CONSOLE_PART_FOLDER,
  CONTRIBUTOR_MANIFEST_FILE,
  CONTRIBUTOR_SIGNATURE_FILE,
  type ContributorManifest,
  contributorChecksum,
  contributorManifestSchema,
  verifyManifestSignature,
} from '@forepath/shared/shared/util-release-signing';

import {
  CONSOLE_PARTS_ELEMENT_ID,
  CONSOLE_PARTS_PATH,
  CONSOLE_PARTS_REFRESH_MS,
} from './constants/console-parts.constants';
import { registerHtmlAddition } from './html-additions';
import { escapeJsonForHtmlScript } from './runtime-config-html';

export type ConsolePartsLogger = Pick<Console, 'log' | 'warn'>;

/** What the loader in the browser gets, see `@forepath/shared/frontend/util-contributor-loader`. */
export interface ServedConsolePart {
  key: string;
  displayName: string;
  version: string;
  angular: string;
  hostApi: Record<string, number>;
  languages: readonly string[];
  /** Address of the folder with one folder per language. */
  url: string;
}

export interface ConsolePartsOptions {
  /** Address of the backend, for example `https://billing.example.com/api`. `null` when it is not known. */
  apiUrl: () => Promise<string | null>;
  logger?: ConsolePartsLogger;
  /** Our public keys. Only tests replace them. */
  officialKeys?: readonly string[];
  fetchFile?: typeof fetch;
}

interface Announcement {
  key: string;
  checksum: string;
  isOfficial: boolean;
}

interface LoadedPart {
  info: ServedConsolePart;
  files: ReadonlyMap<string, Buffer>;
}

type ExpressLikeRequest = { path: string };
type ExpressLikeResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ExpressLikeResponse;
  end(body?: Buffer): void;
};

const isAnnouncement = (value: unknown): value is Announcement => {
  const { key, checksum } = (value ?? {}) as Partial<Announcement>;

  return typeof key === 'string' && typeof checksum === 'string' && /^[0-9a-f]{64}$/.test(checksum);
};

/**
 * Pages that installed packages add to the console. They are fetched from the backend, checked against the list of the
 * package, and served from the address of the console, so the browser never loads code from elsewhere.
 */
export class ConsoleParts {
  private readonly parts = new Map<string, LoadedPart>();
  private announced: readonly string[] = [];
  private nextRefresh = 0;
  private running?: Promise<void>;

  private readonly logger: ConsolePartsLogger;
  private readonly fetchFile: typeof fetch;
  private readonly officialKeys: readonly string[];

  constructor(private readonly options: ConsolePartsOptions) {
    this.logger = options.logger ?? console;
    this.fetchFile = options.fetchFile ?? fetch;
    this.officialKeys = options.officialKeys ?? CONTRIBUTOR_SIGNING_KEYS;
  }

  /** What the browser should load now. */
  list(): ServedConsolePart[] {
    return this.announced.flatMap((checksum) => this.parts.get(checksum)?.info ?? []);
  }

  /** Tells the loader in the browser what to load. Without packages, the page stays as it is. */
  describe(): string {
    this.refreshSoon();

    const parts = this.list();

    return parts.length === 0
      ? ''
      : `<script type="application/json" id="${CONSOLE_PARTS_ELEMENT_ID}">${escapeJsonForHtmlScript(JSON.stringify(parts))}</script>\n`;
  }

  /** Asks the backend again after a while. Nobody waits for it: a page shows what is known at that moment. */
  refreshSoon(): void {
    if (Date.now() >= this.nextRefresh) void this.refresh();
  }

  /** Never fails. Without the backend, the parts that are known stay. */
  async refresh(): Promise<void> {
    this.nextRefresh = Date.now() + CONSOLE_PARTS_REFRESH_MS;
    this.running ??= this.load()
      .catch((error: Error) => this.logger.warn(`Pages of packages could not be loaded: ${error.message}`))
      .finally(() => (this.running = undefined));
    await this.running;
  }

  /** Serves the files below {@link CONSOLE_PARTS_PATH}. */
  readonly handleRequest = ({ path }: ExpressLikeRequest, response: ExpressLikeResponse): void => {
    const [checksum, ...names] = path.split('/').filter(Boolean);
    const body = this.parts.get(checksum)?.files.get(names.join('/'));

    if (!body) {
      response.status(404).end();

      return;
    }

    response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.end(body);
  };

  private async load(): Promise<void> {
    const apiUrl = await this.options.apiUrl();

    if (!apiUrl) return;

    const address = `${apiUrl.replace(/\/+$/, '')}/console-parts`;
    const response = await this.fetchFile(address);

    // Backends from before packages had pages do not know the address
    if (response.status === 404) return;

    if (!response.ok) throw new Error(`the backend answered with ${response.status}`);

    const announcements = ((await response.json()) as unknown[]).filter(isAnnouncement);

    for (const announcement of announcements) {
      if (this.parts.has(announcement.checksum)) continue;

      try {
        this.parts.set(announcement.checksum, await this.loadPart(address, announcement));
        this.logger.log(`Loaded the pages of the package "${announcement.key}"`);
      } catch (error) {
        this.logger.warn(`The pages of the package "${announcement.key}" are left out: ${(error as Error).message}`);
      }
    }

    this.announced = announcements.map(({ checksum }) => checksum);
  }

  private async loadPart(address: string, { key, checksum, isOfficial }: Announcement): Promise<LoadedPart> {
    const download = async (path: string): Promise<Buffer> => {
      const response = await this.fetchFile(`${address}/${checksum}/${path}`);

      if (!response.ok) throw new Error(`the backend answered with ${response.status} for "${path}"`);

      return Buffer.from(await response.arrayBuffer());
    };
    const list = await download(CONTRIBUTOR_MANIFEST_FILE);
    const manifest = contributorManifestSchema.parse(JSON.parse(list.toString('utf8')));

    if (manifest.key !== key || contributorChecksum(manifest.files) !== checksum) {
      throw new Error('the list does not belong to the package');
    }

    if (isOfficial) {
      const signature = JSON.parse((await download(CONTRIBUTOR_SIGNATURE_FILE)).toString('utf8')) as unknown;
      const check = verifyManifestSignature(list, signature, [...this.officialKeys]);

      if ('reason' in check) throw new Error(check.reason);
    }

    return this.loadFiles(manifest, checksum, download);
  }

  private async loadFiles(
    { key, displayName, version, hostApi, console: part, files }: ContributorManifest,
    checksum: string,
    download: (path: string) => Promise<Buffer>,
  ): Promise<LoadedPart> {
    if (!part) throw new Error('the package has no pages');

    const loaded = new Map<string, Buffer>();

    for (const { path, sha256 } of files.filter((file) => file.path.startsWith(`${CONSOLE_PART_FOLDER}/`))) {
      const body = await download(path);

      if (createHash('sha256').update(body).digest('hex') !== sha256) throw new Error(`"${path}" was changed`);

      loaded.set(path.slice(CONSOLE_PART_FOLDER.length + 1), body);
    }

    const info = { key, displayName, version, hostApi, ...part, url: `${CONSOLE_PARTS_PATH}/${checksum}` };

    return { info, files: loaded };
  }
}

/** Connects the pages of packages with the server of a console. */
export function registerConsoleParts(
  app: { use(path: string, handler: ConsoleParts['handleRequest']): unknown },
  options: ConsolePartsOptions,
): ConsoleParts {
  const parts = new ConsoleParts(options);

  app.use(CONSOLE_PARTS_PATH, parts.handleRequest);
  registerHtmlAddition(() => parts.describe());

  return parts;
}
