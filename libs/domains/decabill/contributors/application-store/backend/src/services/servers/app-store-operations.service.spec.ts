import { CONTAINER_MANAGER_API } from '@decabill/container-manager-api';
import { NETWORK_MANAGER_API } from '@decabill/network-manager-api';
import { AUDIT_LOG, EVENTS } from '@forepath/decabill/backend/util-contributor-host';
import { parseManifest } from '@forepath/decabill/shared/util-app-store';

import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { STORE_SERVICES } from '../../testing/store-services.testing';
import { wire } from '../../testing/wire.testing';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

import { AppStoreOperationsService } from './app-store-operations.service';

const manifest = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: valkey
version: 1.1.0
appVersion: "9.0.6"
ports:
  - { name: valkey, service: valkey, target: 6379, hostPort: 16379 }
updates:
  steps:
    - { name: check, phase: after, service: valkey, command: ["valkey-cli", "ping"] }
`);

function installation(overrides: Partial<AppStoreInstallationEntity> = {}): AppStoreInstallationEntity {
  return {
    id: 'inst-1',
    tenantId: 'default',
    subscriptionId: 'sub-1',
    subscriptionItemId: 'item-1',
    userId: 'user-1',
    repositoryId: 'repo-1',
    repositoryName: 'official',
    app: 'valkey',
    version: '1.0.0',
    appVersion: '9.0.5',
    name: 'cache',
    project: 'as-cache',
    role: 'app',
    status: 'queued',
    statusMessage: null,
    userValues: {},
    values: { VALKEY_PASSWORD: 'kept' },
    outputs: null,
    bindings: {
      ports: { valkey: { mode: 'public', hostPort: 16379, address: '' } },
      http: {},
      dependencies: {},
      networks: [],
    },
    regenerate: [],
    composeYaml: 'old compose',
    envFile: "A='1'\n",
    previousVersion: null,
    previousComposeYaml: null,
    previousEnvFile: null,
    previousValues: null,
    takedownReason: null,
    runningCount: 0,
    containerCount: 0,
    lastDeployedAt: new Date('2026-12-01T00:00:00Z'),
    lastCheckedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as AppStoreInstallationEntity;
}

describe('AppStoreOperationsService', () => {
  let row: AppStoreInstallationEntity;
  let installations: Record<string, jest.Mock>;
  let operations: Record<string, jest.Mock>;
  let containerManager: Record<string, jest.Mock>;
  let planner: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let networkApi: Record<string, jest.Mock>;
  let execResults: Record<string, { code: number; stdout: string; stderr?: string }>;
  let service: AppStoreOperationsService;
  const target = { subscriptionId: 'sub-1', itemId: 'item-1', item: {}, ownerUserId: 'user-1' };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    row = installation();
    installations = {
      findById: jest.fn(async () => row),
      findByItemAndName: jest.fn(async () => null),
      updateStatus: jest.fn(async (_id, data) => Object.assign(row, data)),
      save: jest.fn(async (entity) => entity),
      delete: jest.fn(),
      create: jest.fn(),
    };
    operations = {
      create: jest.fn(async (data) => ({ id: 'op-x', ...data })),
      listQueued: jest.fn(async () => []),
      findRunningByItem: jest.fn(async () => null),
      claim: jest.fn(async () => true),
      finish: jest.fn(),
      failStale: jest.fn(async () => 0),
    };
    execResults = {
      compose: { code: 0, stdout: '' },
      ss: { code: 0, stdout: '' },
      ps: { code: 0, stdout: JSON.stringify({ Service: 'valkey', State: 'running', Health: '' }) },
      exec: { code: 0, stdout: 'PONG' },
    };
    containerManager = {
      getTarget: jest.fn(async () => target),
      exec: jest.fn(async (_target, script: string) => {
        if (script.includes('docker compose version')) return execResults['compose'];

        if (script.includes('ss -Htlnu')) return execResults['ss'];

        if (script.includes(' ps -a --format json')) return execResults['ps'];

        return execResults['exec'];
      }),
      deployOwned: jest.fn(),
      removeOwned: jest.fn(),
      isLeftOver: jest.fn(async () => false),
    };
    planner = {
      plan: jest.fn(async () => ({
        values: { VALKEY_PASSWORD: 'kept' },
        outputs: [{ key: 'URL', value: 'redis://x', secret: true }],
        composeYaml: 'new compose',
        env: "VALKEY_PASSWORD='kept'\n",
      })),
      owner: jest.fn((id: string) => ({ module: 'application-store', ref: id })),
      releaseLeases: jest.fn(async () => []),
      publishLeases: jest.fn(async () => undefined),
      projectName: jest.fn((name: string) => `as-${name}`),
    };
    events = { installation: jest.fn() };
    networkApi = {
      peekReadiness: jest.fn(async () => 'ready'),
      applyOwnedChange: jest.fn(),
      removeOwned: jest.fn(async () => ({})),
    };
    service = wire(STORE_SERVICES, [
      [AppStoreInstallationsRepository, installations],
      [AppStoreOperationsRepository, operations],
      [
        AppStoreAccessService,
        {
          assertService: jest.fn(async () => ({
            subscription: { id: 'sub-1' },
            item: { id: 'item-1', hostname: 'abc' },
            ownerUserId: 'user-1',
            asAdmin: true,
            modules: { dnsManager: false, networkManager: true, interconnect: false, containerManager: true },
          })),
          publicIpv4: jest.fn(() => '203.0.113.5'),
          serviceFqdn: jest.fn(async () => 'abc.spirde.com'),
        },
      ],
      [
        AppStoreCatalogService,
        {
          requireVersion: jest.fn(async () => ({
            installable: true,
            manifest,
            composeYaml: 'template',
            version: '1.1.0',
          })),
          getApp: jest.fn(async () => ({ title: { en: 'Valkey' } })),
          listApps: jest.fn(async () => []),
        },
      ],
      [AppStorePlannerService, planner],
      [AppStoreLeasesService, planner],
      [AppStoreEventsService, events],
      [CONTAINER_MANAGER_API, { hosts: containerManager, projects: containerManager }],
      [AUDIT_LOG, { log: jest.fn() }],
      [EVENTS, { publish: jest.fn() }],
      [NETWORK_MANAGER_API, networkApi],
    ])(AppStoreOperationsService);
  });

  afterEach(() => jest.useRealTimers());

  const run = async (kind: string, params: object = {}) => {
    operations['listQueued'].mockResolvedValueOnce([
      {
        id: 'op-1',
        installationId: 'inst-1',
        subscriptionItemId: 'item-1',
        kind,
        params,
        actorUserId: 'user-1',
        asAdmin: false,
      },
    ]);
    await service.reconcileTenant();
  };

  it('updates an installation: deploys the owned project, runs after-steps and opens public ports', async () => {
    await run('update', { targetVersion: '1.1.0' });

    expect(containerManager['deployOwned']).toHaveBeenCalledWith(
      target,
      { module: 'application-store', ref: 'inst-1' },
      expect.objectContaining({ name: 'as-cache', composeYaml: 'new compose', pull: true }),
      expect.any(Object),
    );
    expect(planner['plan']).toHaveBeenCalledWith(expect.objectContaining({ previous: { VALKEY_PASSWORD: 'kept' } }));
    expect(
      containerManager['exec'].mock.calls.some(([, script]) => String(script).includes("'valkey-cli' 'ping'")),
    ).toBe(true);
    expect(networkApi['applyOwnedChange']).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', itemId: 'item-1' },
      { module: 'application-store', ref: 'inst-1' },
      expect.objectContaining({
        removeRuleRefs: ['inst-1'],
        addRules: [expect.objectContaining({ port: '16379', action: 'allow' })],
      }),
    );
    expect(row.version).toBe('1.1.0');
    expect(row.previousVersion).toBe('1.0.0');
    expect(row.previousComposeYaml).toBe('old compose');
    expect(row.status).toBe('running');
    expect(operations['finish']).toHaveBeenCalledWith('op-1', expect.objectContaining({ status: 'succeeded' }));
    expect(events['installation']).toHaveBeenCalledWith(
      'app_installation.updated',
      row,
      expect.objectContaining({ previousVersion: '1.0.0' }),
    );
  });

  it('keeps waiting while containers are starting and ignores finished one-time services', async () => {
    const ps = (health: string) => ({
      code: 0,
      stdout: JSON.stringify([
        { Service: 'migrate', State: 'exited', ExitCode: 0 },
        { Service: 'valkey', State: 'running', Health: health },
      ]),
    });

    planner['plan'].mockResolvedValue({
      values: {},
      outputs: [],
      composeYaml: 'services:\n  migrate: { image: "a:1", restart: "no" }\n  valkey: { image: "a:1" }\n',
      env: '',
    });
    execResults['ps'] = ps('starting');

    const done = run('redeploy');

    await jest.advanceTimersByTimeAsync(120_000);
    expect(operations['finish']).not.toHaveBeenCalled();
    execResults['ps'] = ps('healthy');
    await jest.advanceTimersByTimeAsync(5_000);
    await done;

    expect(row).toMatchObject({ status: 'running', runningCount: 1, containerCount: 1 });
  });

  it('stops waiting for containers that never finish starting', async () => {
    execResults['ps'] = {
      code: 0,
      stdout: JSON.stringify({ Service: 'valkey', State: 'running', Health: 'starting' }),
    };

    const done = run('redeploy');

    await jest.advanceTimersByTimeAsync(305_000);
    await done;

    expect(row).toMatchObject({ status: 'degraded', statusMessage: '1 of 1 containers are still starting' });
  });

  it('restores the previous version when an update fails', async () => {
    containerManager['deployOwned'].mockRejectedValueOnce(new Error('pull failed')).mockResolvedValueOnce(undefined);

    await run('update', { targetVersion: '1.1.0' });

    expect(containerManager['deployOwned']).toHaveBeenLastCalledWith(
      target,
      { module: 'application-store', ref: 'inst-1' },
      { name: 'as-cache', composeYaml: 'old compose', env: "A='1'\n" },
    );
    expect(operations['finish']).toHaveBeenCalledWith(
      'op-1',
      expect.objectContaining({ status: 'failed', error: expect.stringContaining('1.0.0 was restored') }),
    );
    expect(row.status).toBe('degraded');
    expect(row.version).toBe('1.0.0');
    expect(events['installation']).toHaveBeenCalledWith(
      'app_installation.failed',
      row,
      expect.any(Object),
      expect.any(Object),
    );
  });

  it('publishes DNS on one address beside the resolver of the server, not on every address', async () => {
    const dns = { hostPort: 53, protocol: 'udp' as const, count: 1 };

    execResults['ss'] = { code: 0, stdout: 'udp 127.0.0.53%lo:53\n' };
    // Nothing runs before the deployment (ports of a running installation are not checked).
    const running = execResults['ps'];

    execResults['ps'] = { code: 0, stdout: '' };
    containerManager['deployOwned'].mockImplementation(async () => void (execResults['ps'] = running));
    row.bindings.ports = { dns: { ...dns, mode: 'localhost', address: '' } };
    await run('install');
    expect(containerManager['deployOwned']).toHaveBeenCalledTimes(1);

    execResults['ps'] = { code: 0, stdout: '' };
    row.bindings.ports = { dns: { ...dns, mode: 'public', address: '' } };
    await run('install');
    expect(containerManager['deployOwned']).toHaveBeenCalledTimes(1);
    expect(operations['finish']).toHaveBeenLastCalledWith(
      'op-1',
      expect.objectContaining({
        status: 'failed',
        error: expect.stringContaining('Host port 53 (dns) is already in use'),
      }),
    );
  });

  it('opens public UDP ports and ranges with their protocol', async () => {
    row.bindings.ports = {
      sip: { mode: 'public', hostPort: 5060, address: '', protocol: 'tcp', count: 1 },
      'sip-udp': { mode: 'public', hostPort: 5060, address: '', protocol: 'udp', count: 1 },
      media: { mode: 'public', hostPort: 10000, address: '', protocol: 'udp', count: 100 },
      admin: { mode: 'localhost', hostPort: 9000, address: '', protocol: 'tcp', count: 1 },
    };

    await run('update', { targetVersion: '1.1.0' });

    const change = networkApi['applyOwnedChange'].mock.calls[0]?.[2] as { addRules: object[] };

    expect(change.addRules).toHaveLength(3);
    expect(change.addRules).toEqual([
      expect.objectContaining({ protocol: 'tcp', port: '5060' }),
      expect.objectContaining({ protocol: 'udp', port: '5060' }),
      expect.objectContaining({ protocol: 'udp', port: '10000-10099' }),
    ]);
  });

  it('refuses host ports another program listens on', async () => {
    execResults['ps'] = { code: 0, stdout: '' };
    execResults['ss'] = { code: 0, stdout: 'tcp 0.0.0.0:16379\n' };

    await run('install');

    expect(containerManager['deployOwned']).not.toHaveBeenCalled();
    expect(operations['finish']).toHaveBeenCalledWith(
      'op-1',
      expect.objectContaining({ status: 'failed', error: expect.stringContaining('16379') }),
    );
    // A failed first install is `failed` (a failed change of a running one would be `degraded`).
    expect(row.status).toBe('failed');
  });

  it('refuses the shared ingress when ports 80 / 443 are taken (integrated stacks)', async () => {
    row = installation({
      bindings: {
        ports: {},
        http: { web: { enabled: true, kind: 'service', fqdn: 'abc.spirde.com' } },
        dependencies: {},
        networks: [],
      },
    });
    execResults['ss'] = { code: 0, stdout: 'tcp 0.0.0.0:443\n' };

    await run('install');

    expect(operations['finish']).toHaveBeenCalledWith(
      'op-1',
      expect.objectContaining({ status: 'failed', error: expect.stringContaining('80 and 443') }),
    );
  });

  it('replaces a shared ingress that is left over, and nothing else', async () => {
    row = installation({
      bindings: {
        ports: {},
        http: { web: { enabled: true, kind: 'service', fqdn: 'abc.spirde.com' } },
        dependencies: {},
        networks: [],
      },
    });
    execResults['ss'] = { code: 0, stdout: 'tcp 0.0.0.0:443\n' };
    containerManager['isLeftOver'].mockResolvedValue(true);
    await run('install');
    expect(containerManager['isLeftOver']).toHaveBeenCalledWith(target, 'as-ingress');
    // The next step, so the ports were no obstacle.
    expect(operations['finish']).toHaveBeenCalledWith(
      'op-1',
      expect.objectContaining({ error: expect.stringContaining('No ingress template') }),
    );

    row = installation();
    await run('install');
    expect(containerManager['deployOwned'].mock.calls[0][2]).not.toHaveProperty('replaceLeftOver');

    row = installation({ role: 'ingress', name: 'ingress', project: 'as-ingress' });
    await run('install');
    expect(containerManager['deployOwned'].mock.calls[1][2]).toMatchObject({
      name: 'as-ingress',
      replaceLeftOver: true,
    });
  });

  it('uninstalls: removes the project (data on request), DNS records and firewall openings', async () => {
    await run('uninstall', { deleteData: true });

    expect(containerManager['removeOwned']).toHaveBeenCalledWith(
      target,
      { module: 'application-store', ref: 'inst-1' },
      'as-cache',
      { volumes: true },
      expect.any(Object),
    );
    expect(networkApi['removeOwned']).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', itemId: 'item-1' },
      'application-store',
      'inst-1',
    );
    expect(installations['delete']).toHaveBeenCalledWith('inst-1');
    expect(events['installation']).toHaveBeenCalledWith('app_installation.uninstalled', row, expect.any(Object));
  });

  it('works on several servers at a time, on each of them one after the other', async () => {
    const queue = [
      ['op-1', 'item-off'],
      ['op-2', 'item-off'],
      ['op-3', 'item-1'],
    ].map(([id, subscriptionItemId]) => ({
      id,
      installationId: 'inst-1',
      subscriptionItemId,
      kind: 'redeploy',
      params: {},
    }));
    const order: string[] = [];
    const waits = new Map<string, () => void>();

    operations['listQueued'].mockImplementation(async () => queue.filter(({ id }) => !order.includes(id as string)));
    operations['claim'].mockImplementation(async (id: string) => !!order.push(id));
    jest
      .spyOn(service as never as { execute: (operation: { id: string }) => Promise<void> }, 'execute')
      .mockImplementation(async ({ id }) =>
        id === 'op-1' ? await new Promise<void>((r) => waits.set(id, r)) : undefined,
      );

    const job = service.reconcileTenant();

    await jest.advanceTimersByTimeAsync(1_000);
    // The first server does not answer yet; the other one has its installation already.
    expect(order).toEqual(['op-1', 'op-3']);
    await jest.advanceTimersByTimeAsync(5_000);
    // The job does not wait any longer.
    await job;
    waits.get('op-1')?.();
    await jest.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['op-1', 'op-3', 'op-2']);
  });

  it('runs one operation per service at a time and fails stale ones', async () => {
    operations['findRunningByItem'].mockResolvedValue({ id: 'busy' });

    await run('redeploy');

    expect(operations['claim']).not.toHaveBeenCalled();
    expect(operations['failStale']).toHaveBeenCalled();
  });
});
