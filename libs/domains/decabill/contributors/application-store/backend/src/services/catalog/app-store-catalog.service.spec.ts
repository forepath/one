import { parseManifest } from '@forepath/decabill/shared/util-app-store';

import { notInstallableText } from '../../utils/app-store-catalog.utils';

import { AppStoreCatalogService } from './app-store-catalog.service';

const app = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  title: { en: name },
  summary: { en: `${name} summary` },
  categories: ['tools'],
  license: 'MIT',
  homepage: `https://${name}.example`,
  role: 'app',
  versions: [{ version: '1.0.0', appVersion: '7.1', channel: 'stable' }],
  ...over,
});
const repository = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: id,
  enabled: true,
  index: { apps: [app('gitea'), app('traefik', { role: 'ingress' }), app('nextcloud')] },
  publicListing: true,
  publicApps: null,
  ...over,
});

function setup(repositories: Array<ReturnType<typeof repository>>, installable = true) {
  const service = new AppStoreCatalogService(
    { listAll: async () => repositories } as never,
    {
      listSummaries: async (ids: string[]) =>
        ids.flatMap((repositoryId) =>
          ['gitea', 'traefik', 'nextcloud', 'old'].map((name) => ({
            repositoryId,
            app: name,
            version: '1.0.0',
            installable,
            manifest: name === 'gitea' ? { resources: { minMemoryMb: 512, minDiskGb: 5 } } : {},
          })),
        ),
      listIcons: async () => new Map([['r1/gitea', '<svg/>']]),
    } as never,
  );

  jest.spyOn(service, 'indexOf').mockImplementation((row) => row.index as never);

  return service;
}

describe('AppStoreCatalogService public list', () => {
  it('lists nothing until a repository is switched on', async () => {
    await expect(setup([repository('r1', { publicListing: false })]).listPublicApps()).resolves.toEqual([]);
    await expect(setup([repository('r1', { enabled: false })]).listPublicApps()).resolves.toEqual([]);
  });

  it('lists installable apps without system apps, repository details or duplicates', async () => {
    const apps = await setup([repository('r1'), repository('r2')]).listPublicApps();

    expect(apps.map(({ name }) => name)).toEqual(['gitea', 'nextcloud']);
    expect(apps[0]).toEqual({
      name: 'gitea',
      title: { en: 'gitea' },
      summary: { en: 'gitea summary' },
      categories: ['tools'],
      license: 'MIT',
      homepage: 'https://gitea.example',
      appVersion: '7.1',
      icon: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
      minMemoryMb: 512,
      minDiskGb: 5,
      targets: ['server'],
    });
    expect(apps[1].icon).toBeNull();
    expect(apps[1].minMemoryMb).toBeNull();
  });

  it('lists only the picked apps', async () => {
    const apps = await setup([repository('r1', { publicApps: ['nextcloud', 'traefik'] })]).listPublicApps();

    expect(apps.map(({ name }) => name)).toEqual(['nextcloud']);
    await expect(setup([repository('r1', { publicApps: [] })]).listPublicApps()).resolves.toEqual([]);
  });

  it('leaves out deprecated apps and apps that cannot be installed', async () => {
    const index = { apps: [app('old', { deprecated: 'gone' })] };

    await expect(setup([repository('r1', { index })]).listPublicApps()).resolves.toEqual([]);
    await expect(setup([repository('r1')], false).listPublicApps()).resolves.toEqual([]);
  });
});

describe('AppStoreCatalogService.requireVersion', () => {
  const version = (composeYaml: string, trusted = false, apps = [app('shop')]) => {
    const service = new AppStoreCatalogService(
      { findById: async () => repository('r1', { trusted, index: { apps } }) } as never,
      {
        find: async () => ({
          repositoryId: 'r1',
          app: 'shop',
          version: '1.0.0',
          // As an earlier release stored it.
          installable: true,
          manifest: parseManifest(
            'apiVersion: apps.decabill.io/v1\nkind: ApplicationTemplate\nname: shop\nversion: 1.0.0\nappVersion: "1"\n',
          ),
          composeYaml,
          composeSwarmYaml: null,
        }),
      } as never,
    );

    jest.spyOn(service, 'indexOf').mockImplementation((row) => row.index as never);

    return service.requireVersion('r1', 'shop', '1.0.0');
  };
  const image = `acme/shop:1@sha256:${'a'.repeat(64)}`;

  it('checks a stored version against the rules of this release', async () => {
    expect((await version(`services:\n  web:\n    image: ${image}\n`)).installable).toBe(true);
    expect((await version(`services:\n  web:\n    image: ${image}\n    privileged: "true"\n`)).installable).toBe(false);
  });

  it('names the service and what has to be changed in the template', async () => {
    const refused = await version(
      `services:\n  db:\n    image: ${image}\n    container_name: as-db\n  web:\n    image: ${image}\n`,
    );

    expect(refused.installable).toBe(false);
    expect(notInstallableText(refused)).toMatch(
      /^Version 1\.0\.0 did not pass the policy check and cannot be installed\. .*service db: .*Correct the template in its repository$/,
    );
    expect(notInstallableText({ version: '1.0.0', lint: null })).toBe(
      'Version 1.0.0 did not pass the policy check and cannot be installed',
    );
  });

  it('leaves alone what is not offered any more', async () => {
    expect(
      (await version(`services:\n  web:\n    image: ${image}\n    privileged: true\n`, false, [])).installable,
    ).toBe(true);
  });
});
