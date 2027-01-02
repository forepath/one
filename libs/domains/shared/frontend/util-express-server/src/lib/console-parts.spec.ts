import { createHash } from 'node:crypto';

import {
  contributorChecksum,
  contributorManifestBytes,
  type ContributorManifest,
  generateReleaseKeyPair,
  signContributorManifest,
} from '@forepath/shared/shared/util-release-signing';

import { ConsoleParts, registerConsoleParts } from './console-parts';
import { CONSOLE_PARTS_REFRESH_MS } from './constants/console-parts.constants';
import { addHtmlAdditions, clearHtmlAdditions } from './html-additions';

describe('ConsoleParts', () => {
  const key = generateReleaseKeyPair();
  const code = 'export default "</script>";';
  const logger = { log: jest.fn(), warn: jest.fn() };
  const files = new Map<string, string | Buffer>();
  const fetchFile = jest.fn(async (url: string) => {
    const body = files.get(url.replace('https://api.example.com/api/console-parts', ''));

    return new Response(typeof body === 'string' ? body : body && new Uint8Array(body), {
      status: body === undefined ? 404 : 200,
    });
  });
  const create = (apiUrl: string | null = 'https://api.example.com/api/'): ConsoleParts =>
    new ConsoleParts({
      apiUrl: async () => apiUrl,
      officialKeys: [key.publicKeyPem],
      fetchFile: fetchFile as unknown as typeof fetch,
      logger,
    });
  const offer = (values: Partial<ContributorManifest> = {}, isOfficial = true): string => {
    const hash = (text: string) => createHash('sha256').update(text).digest('hex');
    const manifest: ContributorManifest = {
      schemaVersion: 1,
      key: 'acme',
      displayName: 'Acme',
      package: '@decabill/acme',
      version: '1.0.0',
      hostApi: { decabill: 1 },
      publicRoutes: [],
      console: { angular: '22.2', languages: ['en'] },
      files: [
        { path: 'console/en/index.js', sha256: hash(code), size: code.length },
        { path: 'index.js', sha256: hash('secret'), size: 6 },
      ],
      ...values,
    };
    const checksum = contributorChecksum(manifest.files);

    files.set('', JSON.stringify([{ key: 'acme', checksum, isOfficial }, { key: 'broken' }]));
    files.set(`/${checksum}/contributor-manifest.json`, contributorManifestBytes(manifest));
    files.set(
      `/${checksum}/contributor-manifest.json.sig`,
      JSON.stringify(signContributorManifest(manifest, key.privateKeyPem)),
    );
    files.set(`/${checksum}/console/en/index.js`, code);

    return checksum;
  };
  const request = (parts: ConsoleParts, path: string): { status: number; body?: string; type?: string } => {
    const result: { status: number; body?: string; type?: string } = { status: 200 };
    const response = {
      setHeader: (name: string, value: string) => void (name === 'Content-Type' && (result.type = value)),
      status: (status: number) => ((result.status = status), response),
      end: (body?: Buffer) => void (result.body = body?.toString()),
    };

    parts.handleRequest({ path }, response);

    return result;
  };

  beforeEach(() => {
    files.clear();
    jest.clearAllMocks();
    clearHtmlAdditions();
  });

  it('serves the checked files of the console part from its own address', async () => {
    const checksum = offer();
    const parts = create();

    await parts.refresh();

    expect(parts.list()).toEqual([
      {
        key: 'acme',
        displayName: 'Acme',
        version: '1.0.0',
        hostApi: { decabill: 1 },
        angular: '22.2',
        languages: ['en'],
        url: `/console-parts/${checksum}`,
      },
    ]);
    expect(request(parts, `/${checksum}/en/index.js`)).toEqual({
      status: 200,
      body: code,
      type: 'text/javascript; charset=utf-8',
    });
    expect(request(parts, `/${checksum}/index.js`).status).toBe(404);
    expect(request(parts, '/unknown/en/index.js').status).toBe(404);
  });

  it('leaves out what was changed, or is not signed by us although it should be', async () => {
    const checksum = offer();

    files.set(`/${checksum}/console/en/index.js`, 'changed');
    const parts = create();

    await parts.refresh();
    expect(parts.list()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('"console/en/index.js" was changed'));

    offer();
    files.set(`/${checksum}/contributor-manifest.json.sig`, '{}');
    await parts.refresh();
    expect(parts.list()).toEqual([]);

    offer({}, false);
    files.delete(`/${checksum}/contributor-manifest.json.sig`);
    await parts.refresh();
    expect(parts.list()).toHaveLength(1);
  });

  it('keeps what it has while the backend cannot be reached, and drops removed packages', async () => {
    offer();
    const parts = create();

    await parts.refresh();
    fetchFile.mockRejectedValueOnce(new Error('no connection'));
    await parts.refresh();
    expect(parts.list()).toHaveLength(1);

    files.set('', '[]');
    await parts.refresh();
    expect(parts.list()).toEqual([]);
  });

  it('works without a backend address and with older backends', async () => {
    await create(null).refresh();
    expect(fetchFile).not.toHaveBeenCalled();

    await create().refresh();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('tells the browser what to load, and asks for new packages once in a while', async () => {
    offer({ displayName: '</script>' });
    const app = { use: jest.fn() };
    const parts = registerConsoleParts(app, {
      apiUrl: async () => 'https://api.example.com/api',
      officialKeys: [key.publicKeyPem],
      fetchFile: fetchFile as unknown as typeof fetch,
      logger,
    });

    expect(app.use).toHaveBeenCalledWith('/console-parts', parts.handleRequest);
    expect(addHtmlAdditions('<head></head>')).toBe('<head></head>');

    await parts.refresh();
    const html = addHtmlAdditions('<head></head>');

    expect(html).toContain('<script type="application/json" id="console-parts">[{"key":"acme"');
    expect(html.match(/<\/script>/g)).toHaveLength(1);

    const calls = fetchFile.mock.calls.length;

    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + CONSOLE_PARTS_REFRESH_MS);
    parts.describe();
    await parts.refresh();
    expect(fetchFile.mock.calls.length).toBe(calls + 1);
    jest.restoreAllMocks();
  });
});
