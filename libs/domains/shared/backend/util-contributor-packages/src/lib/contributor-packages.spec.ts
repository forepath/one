import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { resetPluginPathIndexCache } from '@forepath/shared/backend/util-dynamic-provider-registry';
import {
  CONTRIBUTOR_MANIFEST_FILE,
  CONTRIBUTOR_SIGNATURE_FILE,
  contributorManifestBytes,
  createContributorManifest,
  generateReleaseKeyPair,
  signContributorManifest,
} from '@forepath/shared/shared/util-release-signing';

import { type ContributorPackagesOptions, loadContributorPackages } from './contributor-packages';

const OURS = generateReleaseKeyPair();
const OPERATOR = generateReleaseKeyPair();
const PUBLIC_ROUTE = 'GET /contributor/addon/acme/status';

describe('loadContributorPackages', () => {
  let pluginPath: string;

  const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(pluginPath, path)), { recursive: true });
    writeFileSync(join(pluginPath, path), content);
  };
  const sign = async (privateKeyPem?: string, key = 'acme'): Promise<void> => {
    const manifest = await createContributorManifest(join(pluginPath, 'acme'), {
      key,
      displayName: 'Acme',
      hostApi: { decabill: 1 },
      publicRoutes: [PUBLIC_ROUTE],
    });

    write(`acme/${CONTRIBUTOR_MANIFEST_FILE}`, contributorManifestBytes(manifest).toString());

    if (privateKeyPem) {
      write(`acme/${CONTRIBUTOR_SIGNATURE_FILE}`, JSON.stringify(signContributorManifest(manifest, privateKeyPem)));
    }
  };
  const load = (options: Partial<ContributorPackagesOptions> = {}) =>
    loadContributorPackages({
      list: 'file:acme',
      listName: 'DECABILL_CONTRIBUTORS',
      pluginPath,
      officialKeys: [OURS.publicKeyPem],
      operatorKeys: [OPERATOR.publicKeyPem],
      ...options,
    });

  beforeEach(() => {
    resetPluginPathIndexCache();
    pluginPath = mkdtempSync(join(tmpdir(), 'contributor-packages-'));
    write('acme/package.json', JSON.stringify({ name: '@forepath/acme', version: '1.0.0', main: 'index.js' }));
    write(
      'acme/index.js',
      "exports.default = { registration: 1, kind: 'contributor', key: 'acme', family: 'addon', apiVersion: 1 };",
    );
  });

  afterEach(() => rmSync(pluginPath, { recursive: true, force: true }));

  it('loads our packages and marks them as official', async () => {
    await sign(OURS.privateKeyPem);

    const { packages, external } = await load();

    expect(packages).toMatchObject([
      { state: 'loaded', official: true, unconfirmed: false, signature: 'signed', displayName: 'Acme' },
    ]);
    expect(external).toMatchObject([
      { registration: { key: 'acme' }, publicRoutes: [PUBLIC_ROUTE], mayKeepTables: false },
    ]);
  });

  it('takes the description of its routes from the package', async () => {
    write('acme/src/spec/openapi.yaml', 'paths:\n  /contributor/addon/acme/status:\n    get: { summary: Status }\n');
    await sign(OURS.privateKeyPem);

    const [{ registration }] = (await load()).external;

    expect(registration.openapi).toEqual({
      paths: { '/contributor/addon/acme/status': { get: { summary: 'Status' } } },
    });
  });

  it('loads packages that the operator trusts, without the mark', async () => {
    await sign(OPERATOR.privateKeyPem);

    expect((await load()).packages).toMatchObject([{ state: 'loaded', official: false, unconfirmed: false }]);
  });

  it('waits for a confirmation without running the package', async () => {
    write('acme/index.js', "throw new Error('must not run');");
    await sign();

    const { packages, external } = await load();

    expect(external).toEqual([]);
    expect(packages).toMatchObject([{ state: 'waiting', signature: 'unsigned', publicRoutes: [PUBLIC_ROUTE] }]);
  });

  it('accepts a confirmation only for exactly these files', async () => {
    await sign();

    const confirmed = new Set([(await load()).packages[0]?.checksum ?? '']);

    expect((await load({ confirmed })).packages).toMatchObject([{ state: 'loaded', unconfirmed: false }]);

    write('acme/more.js', '');
    expect((await load({ confirmed })).packages).toMatchObject([{ state: 'waiting', signature: 'changed' }]);
  });

  it('keeps older packages running with a warning', async () => {
    write('acme/index.js', 'exports.createProvider = () => ({});');

    const adapt = jest.fn().mockReturnValue({ registration: 1, kind: 'contributor', key: 'old' });

    expect(await load({ keepRunning: true, adapt })).toMatchObject({
      packages: [{ state: 'loaded', unconfirmed: true }],
      external: [{ registration: { key: 'old' }, mayKeepTables: true }],
    });
  });

  it.each([
    ['it contains something else', () => sign(OURS.privateKeyPem, 'other'), 'describes "other", but contains "acme"'],
    ['it exports nothing', () => write('acme/index.js', ''), 'does not export a contributor'],
    ['its code fails', () => write('acme/index.js', "throw new Error('broken');"), 'broken'],
    ['it is missing', () => rmSync(join(pluginPath, 'acme'), { recursive: true }), 'missing package.json'],
  ])('goes on without a package if %s', async (_, prepare, reason) => {
    await prepare();

    const { packages, external } = await load({ keepRunning: true });

    expect(external).toEqual([]);
    expect(packages).toMatchObject([{ state: 'failed', reason: expect.stringContaining(reason) }]);
  });
});
