import { parseManifest } from '@forepath/decabill/shared/util-app-store';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { AppStoreInstallationsService } from './app-store-installations.service';
import { AppStoreLifecycleService } from './app-store-lifecycle.service';

const manifest = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: valkey
version: 1.0.0
appVersion: "9"
compatibleOsImages: ["ubuntu>=22.04"]
env:
  - { key: PASSWORD, secret: true, generate: { length: 24 } }
  - { key: LABEL }
`);

describe('AppStoreInstallationsService', () => {
  let changes: { saveOnServer: jest.Mock };
  let installations: Record<string, jest.Mock>;
  let operations: Record<string, jest.Mock>;
  let runner: Record<string, jest.Mock>;
  let planner: Record<string, jest.Mock>;
  let catalog: Record<string, jest.Mock>;
  let service: AppStoreInstallationsService;
  const context = (osImage = 'ubuntu-24.04') => ({
    subscription: { id: 'sub-1' },
    item: { id: 'item-1', configSnapshot: { osImage } },
    ownerUserId: 'user-1',
    asAdmin: false,
    modules: { dnsManager: false, networkManager: false, interconnect: false, containerManager: true },
  });
  let serviceContext = context();
  const stored = {
    id: 'inst-1',
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    repositoryId: 'repo-1',
    repositoryName: 'official',
    app: 'valkey',
    version: '1.0.0',
    appVersion: '9',
    name: 'cache',
    project: 'as-cache',
    role: 'app',
    status: 'running',
    statusMessage: null,
    takedownReason: null,
    userValues: { LABEL: 'x' },
    values: { PASSWORD: 'secret-value', LABEL: 'x' },
    outputs: [{ key: 'URL', value: 'redis://:secret-value@as-cache-valkey:6379', secret: true }],
    bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
    runningCount: 1,
    containerCount: 1,
    lastDeployedAt: new Date(),
    createdAt: new Date(),
  };
  const create = { repositoryId: 'repo-1', app: 'valkey', version: '1.0.0', name: 'cache', values: { LABEL: 'x' } };

  beforeEach(() => {
    serviceContext = context();
    installations = {
      findByItemAndName: jest.fn(async () => null),
      countByItem: jest.fn(async () => 0),
      findByItem: jest.fn(async () => [stored]),
      findAll: jest.fn(async () => [stored]),
      findByUser: jest.fn(async () => [stored]),
      findByItemAndId: jest.fn(async () => stored),
      findById: jest.fn(async () => stored),
      updateStatus: jest.fn(),
      save: jest.fn(async (entity) => entity),
    };
    changes = { saveOnServer: jest.fn(async (data) => ({ ...stored, ...data, createdAt: new Date() })) };
    operations = {
      findOpenByInstallation: jest.fn(async () => null),
      findRecentByInstallation: jest.fn(async () => []),
    };
    runner = { enqueue: jest.fn(), kick: jest.fn() };
    planner = {
      buildBindings: jest.fn(async () => stored.bindings),
      plan: jest.fn(async () => ({
        values: { PASSWORD: 'generated', LABEL: 'x' },
        outputs: [],
        composeYaml: 'c',
        env: 'e',
      })),
      projectName: jest.fn((name: string) => `as-${name}`),
      owner: jest.fn((id: string) => ({ module: 'application-store', ref: id })),
    };
    catalog = {
      requireVersion: jest.fn(async () => ({ installable: true, manifest, composeYaml: 'c', version: '1.0.0' })),
      getApp: jest.fn(async () => ({ role: 'app', repositoryName: 'official', title: { en: 'Valkey' }, versions: [] })),
    };
    service = new AppStoreInstallationsService(
      installations as never,
      operations as never,
      {
        assertService: jest.fn(async () => serviceContext),
        serviceFqdn: jest.fn(async () => 'abc.spirde.com'),
        serverNames: jest.fn(async () => new Map([['item-1', 'Web shop']])),
      } as never,
      catalog as never,
      planner as never,
      runner as never,
      { findLiveProvisionedWithActiveModule: jest.fn(async () => []) } as never,
      { load: jest.fn(async () => ({ addresses: [], networks: [] })) } as never,
      changes as never,
    );
  });

  it('admin list: every installation of the tenant, or those of one customer', async () => {
    await service.listAll();

    expect(installations['findAll']).toHaveBeenCalled();
    expect(installations['findByUser']).not.toHaveBeenCalled();

    await service.listAll({ userId: 'user-9' });

    expect(installations['findByUser']).toHaveBeenCalledWith('user-9');
  });

  it('suggests a free adjective-noun name and generates one when an install leaves the name out', async () => {
    installations['findByItem'].mockResolvedValue([{ name: 'taken-name' }]);

    const suggested = await service.suggestName('item-1');

    expect(suggested).toMatch(/^[a-z]+-[a-z]+(-[0-9]+)?$/);
    expect(suggested).not.toBe('taken-name');

    await service.create('sub-1', 'item-1', { ...create, name: undefined } as never, { userId: 'user-1' });

    expect(changes.saveOnServer).toHaveBeenCalledWith(
      expect.objectContaining({ name: expect.stringMatching(/^[a-z]+-[a-z]+(-[0-9]+)?$/) }),
    );
  });

  it('stores the planned values (generated secrets fixed at request time) and queues the install', async () => {
    await service.create('sub-1', 'item-1', create as never, { userId: 'user-1' });

    expect(changes.saveOnServer).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'cache',
        project: 'as-cache',
        userValues: { LABEL: 'x' },
        values: { PASSWORD: 'generated', LABEL: 'x' },
        status: 'queued',
      }),
    );
    expect(runner['enqueue']).toHaveBeenCalledWith(
      expect.anything(),
      'install',
      {},
      { actorUserId: 'user-1', asAdmin: false },
    );
    expect(runner['kick']).toHaveBeenCalled();
  });

  it('refuses reserved and taken names, policy failures, the ingress and incompatible systems', async () => {
    await expect(
      service.create('sub-1', 'item-1', { ...create, name: 'ingress' } as never, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    installations['findByItemAndName'].mockResolvedValueOnce(stored);
    await expect(service.create('sub-1', 'item-1', create as never, { userId: 'user-1' })).rejects.toBeInstanceOf(
      ConflictException,
    );

    catalog['requireVersion'].mockResolvedValueOnce({
      installable: false,
      manifest,
      composeYaml: 'c',
      version: '1.0.0',
    });
    await expect(service.create('sub-1', 'item-1', create as never, { userId: 'user-1' })).rejects.toBeInstanceOf(
      ConflictException,
    );

    catalog['getApp'].mockResolvedValueOnce({ role: 'ingress', repositoryName: 'official', versions: [] });
    await expect(service.create('sub-1', 'item-1', create as never, { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );

    serviceContext = context('debian-12');
    await expect(service.create('sub-1', 'item-1', create as never, { userId: 'user-1' })).rejects.toThrow(
      'operating system',
    );
    expect(changes.saveOnServer).not.toHaveBeenCalled();
  });

  it('refuses templates that only run in swarms', async () => {
    catalog['requireVersion'].mockResolvedValue({
      installable: true,
      manifest: { ...manifest, targets: ['swarm'] },
      composeYaml: 'c',
      version: '1.0.0',
    });
    await expect(service.create('sub-1', 'item-1', create, { userId: 'user-1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'APP_STORE_TARGET_UNSUPPORTED' }),
    });
    expect(changes.saveOnServer).not.toHaveBeenCalled();
  });

  it('names the server of an installation', async () => {
    await expect(service.listAll()).resolves.toEqual([
      expect.objectContaining({ target: 'server', serverName: 'Web shop', swarm: null, statusCode: null }),
    ]);
  });

  it('rejects malformed values', async () => {
    await expect(
      service.create('sub-1', 'item-1', { ...create, values: { 'bad key': 'x' } } as never, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create('sub-1', 'item-1', { ...create, values: { LABEL: { nested: true } } } as never, {
        userId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('masks secrets unless revealed', async () => {
    const masked = await service.get('sub-1', 'item-1', 'inst-1', { userId: 'user-1' });
    const revealed = await service.get('sub-1', 'item-1', 'inst-1', { userId: 'user-1' }, { reveal: true });

    expect(masked.values).toEqual({ PASSWORD: '••••••••', LABEL: 'x' });
    expect(masked.outputs[0]?.value).toBe('••••••••');
    expect(revealed.values['PASSWORD']).toBe('secret-value');
    expect(revealed.outputs[0]?.value).toContain('secret-value');
  });

  it('refuses changes while busy, removals of dependencies and data deletion without the typed name', async () => {
    operations['findOpenByInstallation'].mockResolvedValueOnce({ id: 'op' });
    await expect(service.redeploy('sub-1', 'item-1', 'inst-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      ConflictException,
    );

    installations['findByItem'].mockResolvedValueOnce([
      stored,
      {
        ...stored,
        id: 'app-2',
        name: 'shop',
        bindings: { ...stored.bindings, dependencies: { cache: { mode: 'app', installationId: 'inst-1' } } },
      },
    ]);
    await expect(service.remove('sub-1', 'item-1', 'inst-1', {}, { userId: 'user-1' })).rejects.toThrow(
      'shop uses this application',
    );

    await expect(
      service.remove('sub-1', 'item-1', 'inst-1', { deleteData: true, confirm: 'nope' }, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.remove('sub-1', 'item-1', 'inst-1', { deleteData: true, confirm: 'cache' }, { userId: 'user-1' });
    expect(runner['enqueue']).toHaveBeenCalledWith(stored, 'uninstall', { deleteData: true }, expect.any(Object));
  });

  it('updates only to newer installable versions reachable from the current one', async () => {
    await expect(service.update('sub-1', 'item-1', 'inst-1', '1.0.0', { userId: 'user-1' })).rejects.toThrow('newer');

    catalog['requireVersion'].mockResolvedValueOnce({
      installable: true,
      version: '2.0.0',
      composeYaml: 'c',
      manifest: { ...manifest, version: '2.0.0', updates: { from: '>=1.5.0', steps: [] } },
    });
    await expect(service.update('sub-1', 'item-1', 'inst-1', '2.0.0', { userId: 'user-1' })).rejects.toThrow(
      'directly',
    );
  });
});

describe('AppStoreLifecycleService', () => {
  it('keeps the add-on on a server that receives the web addresses of a swarm', async () => {
    const webEntry = { serverGoes: jest.fn(async () => undefined) };
    const lifecycle = new AppStoreLifecycleService(
      { findBySubscription: jest.fn(async () => []) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      { findAll: jest.fn(async () => [{ servers: [{ subscriptionId: 'sub-1', itemId: 'item-1' }] }]) } as never,
      webEntry as never,
    );
    const guard = (subscriptionId: string) =>
      lifecycle.canDeactivate({
        subscriptionId,
        addonId: 'x',
        moduleKey: 'application-store',
        activeModuleKeys: [],
        phase: 'config-change',
      });

    await expect(guard('sub-1')).resolves.toMatchObject({ allowed: false, code: 'APP_STORE_DEPENDENCY_IN_USE' });
    await expect(guard('sub-2')).resolves.toEqual({ allowed: true });
  });

  it('refuses removing the add-on while applications are installed (the ingress alone does not count)', async () => {
    const rows = [
      { id: 'a', subscriptionItemId: 'item-1', role: 'ingress', name: 'ingress' },
      { id: 'b', subscriptionItemId: 'item-1', role: 'app', name: 'cache' },
    ];
    const lifecycle = new AppStoreLifecycleService(
      { findBySubscription: jest.fn(async () => rows) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const guard = {
      subscriptionId: 'sub-1',
      addonId: 'x',
      moduleKey: 'application-store',
      activeModuleKeys: [],
      phase: 'config-change' as const,
    };

    expect(await lifecycle.canDeactivate(guard)).toEqual(
      expect.objectContaining({ allowed: false, message: expect.stringContaining('cache') }),
    );

    rows.pop();
    expect(await lifecycle.canDeactivate(guard)).toEqual({ allowed: true });
  });
});
