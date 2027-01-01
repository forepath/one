import { swarmWebNetworkName, webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { runWithTenantId } from '@forepath/shared/backend';

import {
  customer,
  gatewayOf,
  REPOSITORY,
  type Server,
  setupStore,
  StoreWorld,
  SWARM,
} from '../utils/__fixtures__/store-world';

const manifest = (version: string, more = '') => `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: ${version}
appVersion: "${version}"
targets: [swarm]
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: GREETING }
http:
  - { name: web, service: web, port: 8080, hostname: optional }
${more}`;
const compose = (tag: string) => `services:
  web:
    image: acme/shop:${tag}
    environment: { SECRET: "\${SECRET}", GREETING: "\${GREETING}" }
`;
const STEPS = `updates:
  steps:
    - { name: dump, phase: before, service: web, command: [dump] }
    - { name: check, phase: before, service: web, command: [check] }
    - { name: migrate, phase: after, service: web, command: [migrate] }
    - { name: tidy, phase: after, service: web, command: [tidy] }
`;
const INGRESS = 'services:\n  traefik:\n    image: traefik:v3.8.3\n';
const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
/** Every call takes minutes: `KILL_STRIDE=1` after a change of the phases. */
const STRIDE = Number(process.env['KILL_STRIDE'] ?? 7);
const FIRST = Number(process.env['KILL_FIRST'] ?? 1);

interface Stage {
  world: StoreWorld;
  t: ReturnType<typeof setupStore>;
  entry: Server;
  next: Server;
}

/** One application with a name of its own domain and a random one, running; `restart`: a new process over the same data. */
async function stage(): Promise<Stage> {
  const world = new StoreWorld();
  const modules = ['application-store', 'container-manager', 'dns-manager'];
  const entry = world.server('a', modules);
  const next = world.server('b', modules);

  world.swarm([entry, next]);
  world.template(manifest('1.0.0'), compose('1'));
  world.template(manifest('1.1.0', STEPS), compose('2'));
  world.swarms.volumes = ['v1'];
  world.grants = {
    [entry.item.subscriptionId]: [{ id: 'g1', root: 'example.com', writable: true }],
    [next.item.subscriptionId]: [{ id: 'g2', root: 'example.com', writable: true }],
  };

  const s = { world, entry, next, t: restart(world) };

  for (const server of [entry, next]) {
    await tenant(() =>
      s.t.installations.create({
        name: 'ingress',
        role: 'ingress',
        subscriptionId: server.item.subscriptionId,
        subscriptionItemId: server.item.id,
        status: 'running',
        composeYaml: INGRESS,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      } as never),
    );
  }

  await choose(s, entry);

  return s;
}

/** The same data again, so that every run starts from the same point. */
function copyOf({ world }: Stage): Stage {
  const { swarms, ...data } = world;
  const copy = Object.assign(new StoreWorld(), structuredClone(data));

  Object.assign(copy.swarms, structuredClone({ ...swarms }));

  const [entry, next] = copy.servers as [Server, Server];

  return { world: copy, entry, next, t: restart(copy) };
}

function restart(world: StoreWorld): Stage['t'] {
  Object.assign(world, { calls: 0, killAt: null, dead: false });

  const t = setupStore(world);

  jest.spyOn(t.swarmRunner, 'kick').mockImplementation(() => undefined);

  return t;
}

const choose = ({ t }: Stage, server: Server) =>
  tenant(() => t.service.setWebEntry(SWARM, { mode: 'single', servers: [server.item.id] } as never, customer));
const install = ({ t }: Stage, name = 'one', fqdn = 'shop') =>
  tenant(() =>
    t.service.create(
      SWARM,
      {
        repositoryId: REPOSITORY,
        app: 'shop',
        version: '1.0.0',
        name,
        http: { web: { enabled: true, kind: 'dns', grantId: 'g1', recordName: fqdn } },
      } as never,
      customer,
    ),
  );
const row = ({ world }: Stage, name = 'one') => [...world.installationRows.values()].find((app) => app.name === name);

/** The job, for some minutes. */
async function run({ t }: Stage, times = 12): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    jest.setSystemTime(Date.now() + 65_000);
    await tenant(() => t.swarmRunner.reconcileTenant());
  }
}

/** Everything a customer would notice, without ids, times and random values. */
function outcome(s: Stage): unknown {
  const { world } = s;
  const app = row(s);
  const secret = app?.values?.['SECRET'];
  const names: Array<[string | undefined, string]> = [
    [secret, 'SECRET'],
    [app?.id, 'ID'],
    [app?.id.replaceAll('-', ''), 'ID'],
    [app?.id.replaceAll('-', '').slice(0, 24), 'ID'],
    ...world.servers.flatMap(
      ({ item }): Array<[string, string]> => [
        [item.id, item.hostname],
        [item.subscriptionId, `${item.hostname}-subscription`],
      ],
    ),
  ];
  const facts = {
    app: app && [app.status, app.statusCode, app.version, app.previousVersion, app.webError, app.webServer?.itemId],
    routes: app?.routes.map(({ fqdn }) => fqdn),
    operations: [...world.operationRows.values()].map(({ kind, status, errorCode }) => [kind, status, errorCode]),
    planned: [...world.operationRows.values()].filter(({ planned }) => planned).length,
    stacks: [...world.swarms.stacks.values()].map(({ name, state, composeYaml, env }) => [
      name,
      state,
      composeYaml,
      env,
    ]),
    gateways: world.servers.map(({ projects }) => projects.size),
    networks: world.swarms.networks.size,
    records: world.records.map(({ subscriptionId, name, content }) => [subscriptionId, name, content]),
    names: [...world.names.keys()],
    cleanups: world.cleanupRows.size,
    follow: [...world.entryRows.values()].map(({ follow, state }) => [follow, state]),
    deleted: [...new Set(world.swarms.deleted)],
  };

  return JSON.parse(
    names.reduce((text, [value, name]) => (value ? text.split(value).join(name) : text), JSON.stringify(facts)),
  );
}

describe('a process that is killed', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
  afterEach(() => jest.useRealTimers());

  const scenarios: Record<string, { prepare?: (s: Stage) => Promise<void>; request: (s: Stage) => Promise<unknown> }> =
    {
      install: { request: install },
      change: {
        request: ({ t, ...s }) =>
          tenant(() =>
            t.service.change(
              SWARM,
              row({ t, ...s })?.id as string,
              { values: { GREETING: 'hi' }, http: { web: { enabled: false } } } as never,
              customer,
            ),
          ),
      },
      redeploy: { request: (s) => tenant(() => s.t.service.redeploy(SWARM, row(s)?.id as string, customer)) },
      update: { request: (s) => update(s) },
      'update that fails': {
        prepare: async ({ world }) => void (world.swarms.broken = ['acme/shop:2']),
        request: (s) => update(s),
      },
      'update that crashes': {
        prepare: async ({ world }) => void (world.swarms.exiting = ['acme/shop:2']),
        request: (s) => update(s),
      },
      'change of an update that waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: async (s) => {
          const { t, world } = s;

          await tenant(() =>
            t.service.change(SWARM, row(s)?.id as string, { values: { GREETING: 'hi' } } as never, customer),
          );
          world.swarms.broken = [];
        },
      },
      'another entry server while an update waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: async (s) => {
          await choose(s, s.next);
          s.world.swarms.broken = [];
        },
      },
      'removal of an update that waits for its containers': {
        prepare: async (s) => await waiting(s),
        request: (s) =>
          tenant(() =>
            s.t.service.remove(SWARM, row(s)?.id as string, { deleteData: true, confirm: 'one' } as never, customer),
          ),
      },
      'entry server': { request: (s) => choose(s, s.next) },
      removal: {
        request: (s) =>
          tenant(() =>
            s.t.service.remove(SWARM, row(s)?.id as string, { deleteData: true, confirm: 'one' } as never, customer),
          ),
      },
    };
  const waiting = async (s: Stage) => {
    s.world.swarms.broken = ['acme/shop:2'];
    await update(s);
    await run(s, 2);
    expect([...s.world.operationRows.values()].at(-1)?.progress.phase).toBe('settling');
  };
  const update = (s: Stage) =>
    tenant(() => s.t.service.update(SWARM, row(s)?.id as string, { version: '1.1.0' } as never, customer));

  for (const [name, { prepare, request }] of Object.entries(scenarios)) {
    it(`at any point (${name}) leaves work that another one finishes`, async () => {
      const s = await stage();

      if (name !== 'install') {
        await install(s);
        await run(s, 4);
        expect(row(s)).toMatchObject({ status: 'running', webError: null });
      }

      await prepare?.(s);
      await request(s);

      const now = Date.now();
      const follow = async (one: Stage) => await run(one, name === 'update that fails' ? 24 : 8);
      const whole = copyOf(s);

      await follow(whole);

      const calls = whole.world.calls;
      const expected = outcome(whole);

      expect(calls).toBeGreaterThan(20);

      for (let call = FIRST; call <= calls; call += STRIDE) {
        for (const done of [false, true]) {
          const killed = copyOf(s);

          jest.setSystemTime(now);
          killed.world.killAt = { call, done };
          await follow(killed).catch(() => undefined);
          killed.t = restart(killed.world);
          // The lease of the process that was killed ends first.
          jest.setSystemTime(Date.now() + 4 * 60_000);
          await follow(killed);

          try {
            expect(outcome(killed)).toEqual(expected);
          } catch (error) {
            throw new Error(
              `Killed at call ${call} (${done ? 'after' : 'before'} it worked): ${(error as Error).message}`,
            );
          }
        }
      }
    }, 600_000);
  }

  it('does not run a finished step of an update again', async () => {
    const s = await stage();

    await install(s);
    await run(s, 4);
    await update(s);

    const exec = jest.spyOn(s.world.swarms, 'execInService');

    exec.mockImplementationOnce(async () => ({ code: 0, stdout: '', stderr: '' }));
    exec.mockImplementationOnce(async () => {
      s.world.dead = true;
      throw new Error('killed');
    });
    await run(s, 1).catch(() => undefined);
    exec.mockRestore();
    s.t = restart(s.world);
    jest.setSystemTime(Date.now() + 4 * 60_000);
    await run(s);
    expect(s.world.swarms.commands).toEqual(['as-one_web: check', 'as-one_web: migrate', 'as-one_web: tidy']);
  });

  it('does not lose its work to a process that woke up late', async () => {
    const s = await stage();

    await install(s);

    const [{ id }] = [...s.world.operationRows.values()];
    const late = (await s.t.operations.lease(id, 'late', 60)) as never;

    jest.setSystemTime(Date.now() + 61_000);
    await run(s);
    expect(row(s)?.status).toBe('running');
    await expect(s.t.operations.saveLeased(late, 60, { status: 'failed' })).rejects.toThrow('Another process');
    expect(s.world.operationRows.get(id)?.status).toBe('succeeded');
  });
});

describe('two requests at the same time', () => {
  let s: Stage;
  const reasons = async (requests: Array<Promise<unknown>>) =>
    (await Promise.allSettled(requests)).map((result) =>
      result.status === 'fulfilled' ? 'accepted' : (result.reason.response?.code ?? String(result.reason)),
    );

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    s = await stage();
  });
  afterEach(() => jest.useRealTimers());

  it('only one change of an application is accepted', async () => {
    await install(s);
    await run(s, 4);

    const id = row(s)?.id as string;

    expect(
      (
        await reasons([
          tenant(() => s.t.service.change(SWARM, id, { values: { GREETING: 'x' } } as never, customer)),
          tenant(() => s.t.service.remove(SWARM, id, {}, customer)),
          tenant(() => s.t.service.remove(SWARM, id, {}, customer)),
        ])
      ).sort(),
    ).toEqual(['APP_STORE_INSTALLATION_BUSY', 'APP_STORE_INSTALLATION_BUSY', 'accepted']);
  });

  it('a name and a host name are given once', async () => {
    expect((await reasons([install(s, 'one', 'a'), install(s, 'one', 'b')])).sort()).toEqual([
      'APP_STORE_NAME_TAKEN',
      'accepted',
    ]);
    expect((await reasons([install(s, 'two', 'c'), install(s, 'three', 'c')])).sort()).toEqual([
      'APP_STORE_INVALID_VALUES',
      'accepted',
    ]);
  });

  it('an installation and another entry server', async () => {
    const result = await reasons([install(s), choose(s, s.next)]);

    expect(result).toContain('accepted');
    await run(s);

    const { servers } = [...s.world.entryRows.values()][0];
    const app = row(s);

    if (app) expect([app.status, app.webServer?.itemId]).toEqual(['running', servers[0].itemId]);
  });
});

describe('web addresses of several applications', () => {
  let s: Stage;

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    s = await stage();
  });
  afterEach(() => jest.useRealTimers());

  it('have a gateway and a network of their own, and a change leaves the others alone', async () => {
    await install(s, 'one', 'a');
    await run(s, 4);
    await install(s, 'two', 'b');
    await run(s, 4);

    const [one, two] = [gatewayOf(s.entry, row(s, 'one')?.id), gatewayOf(s.entry, row(s, 'two')?.id)];

    expect(one?.deploys).toBe(1);
    expect(one?.composeYaml).not.toContain('b.example.com');
    expect(two?.composeYaml).toContain(swarmWebNetworkName(row(s, 'two')?.id as string));
    expect(s.world.swarms.networks.size).toBe(2);
  });

  it('a broken route only concerns its own application', async () => {
    await install(s, 'one', 'a');
    await install(s, 'two', 'b');
    await run(s, 4);

    const one = s.world.installationRows.get(row(s, 'one')?.id as string);

    Object.assign(one as object, { routes: [{ ...one?.routes[0], fqdn: 'x`) || Host(`y' }], gateways: {} });
    await tenant(() => s.t.service.remove(SWARM, row(s, 'two')?.id as string, {}, customer));
    await install(s, 'three', 'c');
    await run(s, 6);
    expect(row(s, 'one')?.webError).toContain('Invalid hostname');
    expect(row(s, 'three')).toMatchObject({ status: 'running', webError: null });
    expect(gatewayOf(s.entry, row(s, 'three')?.id)?.state).toBe('running');
    await tenant(() => s.t.swarmRunner.collectTenant());
    expect(row(s, 'one')).toMatchObject({
      status: 'degraded',
      statusCode: 'web_entry_problem',
      statusMessage: expect.stringContaining('Invalid hostname'),
    });
  });

  it('a server that was the entry for a moment keeps nothing', async () => {
    await install(s);
    await run(s, 4);
    await choose(s, s.next);

    // The former server is being cleaned up while the choice is taken back and repeated.
    const reconcile = tenant(() => s.t.swarmRunner.reconcileTenant());

    await choose(s, s.entry).catch(() => undefined);
    await reconcile;
    await run(s);

    const { servers } = [...s.world.entryRows.values()][0];
    const current = s.world.servers.find(({ item }) => item.id === servers[0].itemId) as Server;
    const former = s.world.servers.find((server) => server !== current) as Server;

    expect([current.projects.size, former.projects.size]).toEqual([1, 0]);
    expect(row(s)?.webServer?.itemId).toBe(current.item.id);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('names stay with the application when its server is chosen again while the gateway is removed', async () => {
    await install(s);
    await run(s, 4);
    await choose(s, s.next);

    const id = row(s)?.id as string;
    const names = () => [...s.world.names].filter(([, owner]) => owner === id).map(([name]) => name);
    const before = names().filter((name) => name.startsWith(s.entry.item.id));
    const release = s.t.changes.releaseNames;
    let back: unknown;

    // Just before the names are released.
    s.t.changes.releaseNames = async (...input: Parameters<typeof release>) => {
      back ??= await choose(s, s.entry);

      return await release(...input);
    };

    await tenant(() => s.t.swarmRunner.reconcileTenant());
    s.t.changes.releaseNames = release;
    expect(before.length).toBeGreaterThan(0);
    expect(names()).toEqual(expect.arrayContaining(before));
    await run(s);
    expect(names().sort()).toEqual(before.sort());
    expect(gatewayOf(s.entry, id)?.state).toBe('running');
  });

  it('containers that only carry the labels of a gateway are left alone', async () => {
    await install(s, 'one', 'a');
    await run(s, 4);

    const id = '99999999-9999-4999-8999-999999999999';
    const removeNetwork = jest.spyOn(s.world.swarms, 'removeNetwork');

    s.entry.projects.set(webGatewayProject(id), {
      composeYaml: '',
      owner: id,
      state: 'running',
      deploys: 1,
      foreign: true,
    });
    await run(s, 2);
    expect(s.entry.projects.has(webGatewayProject(id))).toBe(true);
    expect(s.world.cleanupRows.size).toBe(0);
    expect(removeNetwork).not.toHaveBeenCalled();
    expect(row(s, 'one')).toMatchObject({ status: 'running', webError: null });
  });

  it('after a failed installation no record leads to the server and no network is left', async () => {
    s.world.swarms.next = { state: 'failed', error: 'invalid mount' };
    await install(s);
    await run(s, 1);
    // Docker has taken nothing of it.
    s.world.swarms.stacks.clear();
    await run(s, 3);
    expect(row(s)).toMatchObject({ status: 'failed', statusCode: 'deploy_failed' });
    expect(s.world.records).toEqual([]);
    expect(s.world.swarms.networks.size).toBe(0);
    expect(s.world.cleanupRows.size).toBe(0);

    // The name is still its own, and the installation can be repeated.
    s.world.swarms.next = {};
    await tenant(() => s.t.service.redeploy(SWARM, row(s)?.id as string, customer));
    await run(s);
    expect(row(s)).toMatchObject({ status: 'running' });
    expect(s.world.records).toEqual([expect.objectContaining({ name: 'shop.example.com' })]);
  });

  it('records the provider does not remove are remembered after the application is gone', async () => {
    await install(s);
    await run(s, 4);
    s.world.dnsBroken = true;
    await tenant(() => s.t.service.remove(SWARM, row(s)?.id as string, {}, customer));
    await run(s, 4);
    expect(row(s)).toBeUndefined();
    expect([...s.world.cleanupRows.values()].map(({ kind }) => kind)).toEqual(['names']);
    s.world.dnsBroken = false;
    await run(s, 2);
    expect(s.world.records).toEqual([]);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('a deleted entry server: every application is asked for, and repeated until it worked', async () => {
    await install(s, 'one', 'a');
    await install(s, 'two', 'b');
    await run(s, 4);
    s.world.dnsBroken = true;
    expect(await tenant(() => s.t.webEntry.serverGoes(s.entry.item.subscriptionId))).toBe(false);
    expect(s.world.cleanupRows.size).toBe(2);
    s.entry.item.provisioningStatus = 'failed';
    s.world.dnsBroken = false;
    await run(s, 2);
    expect(s.world.records).toEqual([]);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('an application that lost its operation can be used again', async () => {
    await install(s);
    await run(s, 4);
    Object.assign(s.world.installationRows.get(row(s)?.id as string) as object, {
      status: 'removing',
      updatedAt: new Date(Date.now() - 600_000),
    });
    await tenant(() => s.t.swarmRunner.collectTenant());
    expect(row(s)?.status).toBe('running');
  });
});
