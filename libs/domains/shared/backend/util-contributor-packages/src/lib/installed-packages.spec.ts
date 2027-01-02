import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { resetPluginPathIndexCache } from '@forepath/shared/backend/util-dynamic-provider-registry';
import { resetSettingsOverridesRegistryForTests } from '@forepath/shared/backend/util-settings-overrides';

import type { ContributorPackage } from './contributor-packages';
import { loadInstalledPackages, reportPackages, withProblems } from './installed-packages';

describe('loadInstalledPackages', () => {
  const NAMES = ['ACME_CONTRIBUTORS', 'ACME_CONTRIBUTORS_CONFIRMED', 'OLD_MODULES', 'DYNAMIC_PROVIDER_PLUGIN_PATH'];
  let root: string;

  const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const load = () =>
    loadInstalledPackages({
      application: 'ACME',
      hostModules: {},
      oldLists: ['OLD_MODULES'],
      allowedPrefixes: ['@acme/'],
      appRoot: root,
      officialKeys: [],
    });

  beforeEach(() => {
    resetPluginPathIndexCache();
    resetSettingsOverridesRegistryForTests();
    root = mkdtempSync(join(tmpdir(), 'installed-packages-'));
    write('package.json', '{}');
    write('plugins/cloud/package.json', JSON.stringify({ name: '@acme/cloud', version: '1.0.0', main: 'index.js' }));
    write(
      'plugins/cloud/index.js',
      "exports.default = { registration: 1, kind: 'contributor', key: 'cloud', family: null, apiVersion: 1 };",
    );
    process.env['DYNAMIC_PROVIDER_PLUGIN_PATH'] = join(root, 'plugins');
  });

  afterEach(() => {
    for (const name of NAMES) delete process.env[name];

    rmSync(root, { recursive: true, force: true });
  });

  it('does nothing when nothing is installed', async () => {
    await expect(load()).resolves.toEqual({ packages: [], external: [] });
  });

  it('loads a package once its checksum is in the configuration', async () => {
    process.env['ACME_CONTRIBUTORS'] = 'file:cloud';

    const waiting = await load();

    expect(waiting).toMatchObject({ packages: [{ state: 'waiting', name: '@acme/cloud' }], external: [] });

    process.env['ACME_CONTRIBUTORS_CONFIRMED'] = waiting.packages[0]?.checksum;

    await expect(load()).resolves.toMatchObject({
      packages: [{ state: 'loaded', key: 'cloud', unconfirmed: false }],
      external: [{ registration: { key: 'cloud' } }],
    });
  });

  it('only checks packages from before, and lists each one once', async () => {
    write('plugins/cloud/index.js', "throw new Error('somebody else loads it');");
    process.env['OLD_MODULES'] = 'file:cloud,file:cloud';

    await expect(load()).resolves.toMatchObject({
      packages: [{ state: 'loaded', name: '@acme/cloud', unconfirmed: true }],
      external: [],
    });
  });
});

describe('what happened to the packages', () => {
  const entry = (values: Partial<ContributorPackage>): ContributorPackage => ({
    entry: 'x',
    name: 'x',
    displayName: 'x',
    state: 'loaded',
    official: false,
    unconfirmed: false,
    publicRoutes: [],
    ...values,
  });

  it('marks packages that do not fit to the rest', () => {
    const packages = [entry({ key: 'a' }), entry({ key: 'b' }), entry({ key: 'a', state: 'waiting' })];

    expect(withProblems(packages, [{ key: 'a', message: 'uses a taken route' }])).toMatchObject([
      { state: 'failed', reason: 'it uses a taken route' },
      { state: 'loaded' },
      { state: 'waiting' },
    ]);
  });

  it('tells the operator in the log', () => {
    const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };

    reportPackages(
      [
        entry({ name: 'fine' }),
        entry({ name: 'old', unconfirmed: true }),
        entry({ name: 'new', state: 'waiting', checksum: 'abc' }),
        entry({ name: 'broken', state: 'failed', reason: 'no code' }),
      ],
      logger,
    );

    expect(logger.log).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenLastCalledWith(expect.stringContaining('abc'));
    expect(logger.error).toHaveBeenCalledWith('The package "broken" is not loaded: no code');
  });
});
