import { randomUUID } from 'node:crypto';

import { runWithTenantId } from '@forepath/shared/backend';

import {
  customer,
  gatewayOf,
  REPOSITORY,
  type Server,
  servicesOf,
  setupStore,
  StoreWorld,
  SWARM,
} from '../utils/__fixtures__/store-world';

const manifest = (version: string, more = '', name = 'shop') => `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: ${name}
version: ${version}
appVersion: "${version}"
targets: [server, swarm]
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: GREETING }
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080, modes: [localhost, public], default: localhost }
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
    - { name: dump, phase: before, service: web, command: [dump, --all] }
    - { name: migrate, phase: after, service: web, command: [migrate] }
`;
const INGRESS = 'services:\n  traefik:\n    image: traefik:v3.8.3\n';

describe('applications in swarms', () => {
  let world: StoreWorld;
  let t: ReturnType<typeof setupStore>;
  let entry: Server;
  let other: Server;
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const install = (extra: object = {}) =>
    tenant(() =>
      t.service.create(
        SWARM,
        { repositoryId: REPOSITORY, app: 'shop', version: '1.0.0', name: 'one', ...extra } as never,
        customer,
      ),
    );
  /** The job runs every few seconds. */
  const run = async (times = 8) => {
    for (let i = 0; i < times; i += 1) {
      jest.setSystemTime(Date.now() + 11_000);
      await tenant(() => t.swarmRunner.advanceAll());
    }
  };
  const row = (name = 'one') => [...world.installationRows.values()].find((app) => app.name === name);
  const lastOperation = () => [...world.operationRows.values()].at(-1);
  const choose = (server: Server | null) =>
    tenant(() =>
      t.service.setWebEntry(SWARM, { mode: 'single', servers: server ? [server.item.id] : [] } as never, customer),
    );
  const ingressOn = (server: Server) =>
    tenant(() =>
      t.installations.create({
        name: 'ingress',
        role: 'ingress',
        subscriptionId: server.item.subscriptionId,
        subscriptionItemId: server.item.id,
        status: 'running',
        composeYaml: INGRESS,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      } as never),
    );
  const gateway = (server: Server, name = 'one') => gatewayOf(server, row(name)?.id);
  const refused = (code: string, more: object = {}) => ({ response: expect.objectContaining({ code, ...more }) });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    world = new StoreWorld();
    entry = world.server('a');
    other = world.server('b', ['container-manager']);
    world.swarm([entry, other]);
    world.template(manifest('1.0.0'), compose('1'));
    world.template(manifest('1.1.0', STEPS), compose('2'));
    t = setupStore(world);
    jest.spyOn(t.swarmRunner, 'kick').mockImplementation(() => undefined);
  });

  afterEach(() => jest.useRealTimers());

  describe('install', () => {
    it('deploys a stack of the store, waits until it runs and tells the customer', async () => {
      const dto = await install({ values: { GREETING: 'hi' } });

      expect(dto).toMatchObject({
        status: 'queued',
        target: 'swarm',
        subscriptionId: null,
        itemId: null,
        serverName: null,
        swarm: { id: SWARM, name: 'shop', stackId: null },
      });

      await run(1);
      expect(row()).toMatchObject({ status: 'installing', lastDeployedAt: null });

      await run();

      const stack = [...world.swarms.stacks.values()][0];

      expect(stack).toMatchObject({ name: 'as-one', owner: dto.id });
      expect(stack.env).toMatch(/SECRET='[0-9a-f]{24}'/);
      expect(row()).toMatchObject({ status: 'running', runningCount: 1, containerCount: 1, statusCode: null });
      expect(lastOperation()).toMatchObject({ status: 'succeeded', planned: null });
      expect(world.events.map(({ type }) => type)).toContain('app_installation.installed');
      expect(world.events[0].data).toMatchObject({ swarmId: SWARM, subscriptionId: null, itemId: null });
      expect(JSON.stringify([world.events, lastOperation()?.log])).not.toContain(row()?.values?.['SECRET']);
    });

    it('offers only private and public ports, and a port that is not public anywhere stays private', async () => {
      await expect(install({ ports: { api: { mode: 'localhost' } } })).rejects.toMatchObject(
        refused('APP_STORE_INVALID_VALUES'),
      );

      await install();
      expect(row()?.bindings.ports['api']).toMatchObject({ mode: 'private', hostPort: null });
      await install({ name: 'two', ports: { api: { mode: 'public' } } });
      expect(row('two')?.bindings.ports['api']).toMatchObject({ mode: 'public', hostPort: 18080 });
      await expect(install({ name: 'three', ports: { api: { mode: 'public' } } })).rejects.toMatchObject({
        message: expect.stringContaining('is used by two'),
      });
    });

    it('waits for a swarm that has not started, and a change takes the place of the one that waits', async () => {
      const info = world.swarm([entry, other], { started: false, state: 'planned' });

      await install({ values: { GREETING: 'first' } });
      await run(2);
      expect(row()).toMatchObject({ status: 'waiting', statusCode: 'waiting_swarm' });

      await tenant(() =>
        t.service.change(SWARM, row()?.id as string, { values: { GREETING: 'second' } } as never, customer),
      );
      expect([...world.operationRows.values()].map(({ status, errorCode }) => [status, errorCode])).toEqual([
        ['failed', 'replaced'],
        ['queued', null],
      ]);

      Object.assign(info, { started: true, state: 'active' });
      await run();
      expect(row()).toMatchObject({ status: 'running' });
      expect([...world.swarms.stacks.values()][0].env).toContain('second');
    });

    it('does not install while a question about data is open, and takes the answer along', async () => {
      world.swarms.questions = [{ key: 'data', question: { kind: 'existing' } }];
      await expect(install()).rejects.toMatchObject({
        response: expect.objectContaining({ volumes: expect.any(Array) }),
      });
      expect(world.installationRows.size).toBe(0);
      await install({ volumes: [{ key: 'data', startEmpty: true }] });
      expect(lastOperation()?.progress.volumes).toEqual([{ key: 'data', startEmpty: true }]);
    });

    it('says what it waits for while the swarm holds the stack back', async () => {
      world.swarms.next = { state: 'blocked', openVolumes: 1 };
      await install();
      await run(2);
      expect(row()).toMatchObject({ status: 'waiting', statusCode: 'waiting_volumes' });

      Object.assign([...world.swarms.stacks.values()][0], { uncheckedServers: ['web-2'] });
      await run(1);
      expect(row()).toMatchObject({ statusCode: 'waiting_volumes', statusMessage: expect.stringContaining('web-2') });

      Object.assign([...world.swarms.stacks.values()][0], { openVolumes: 0, error: 'The server b is off' });
      await run(1);
      expect(row()).toMatchObject({ statusCode: 'waiting_server', statusMessage: 'The server b is off.' });
    });

    it('a wrong value can be corrected while the containers do not get ready', async () => {
      world.swarms.questions = [{ key: 'data', question: { kind: 'empty' } }];
      world.swarms.broken = ['acme/shop:1'];

      const deploy = jest.spyOn(world.swarms, 'deployOwned');

      await install({ volumes: [{ key: 'data', action: 'empty' }] });
      await run(3);

      const before = row()?.values?.['SECRET'];

      expect(row()?.status).toBe('installing');
      // A process looks at the containers in this moment.
      await tenant(() => t.operations.lease(lastOperation()?.id as string, 'late', 60));
      world.swarms.questions = [];
      await tenant(() =>
        t.service.change(SWARM, row()?.id as string, { values: { GREETING: 'right' } } as never, customer),
      );
      world.swarms.broken = [];
      await run();
      expect(row()).toMatchObject({ status: 'running', statusCode: null });
      expect(row()?.values).toMatchObject({ GREETING: 'right', SECRET: before });
      // "Start empty" is not said a second time.
      expect(deploy.mock.calls.map(([, , { volumes }]) => volumes?.length ?? 0)).toEqual([1, 0]);
    });

    it('a process that still looked at the containers changes nothing any more', async () => {
      world.swarms.broken = ['acme/shop:1'];
      await install();
      await run(3);

      const runtime = world.swarms.findRuntime.bind(world.swarms);
      const id = row()?.id as string;
      const first = lastOperation()?.id as string;

      world.swarms.findRuntime = async () => {
        world.swarms.findRuntime = runtime;
        await tenant(() => t.service.remove(SWARM, id, {}, customer));

        return await runtime();
      };

      await run(1);
      expect(row()?.status).toBe('removing');
      expect(world.operationRows.get(first)).toMatchObject({ status: 'failed', errorCode: 'replaced' });
      await run();
      expect(world.installationRows.size).toBe(0);
    });

    it('says early and clearly that an application ends over and over', async () => {
      world.swarms.exiting = ['acme/shop:1'];
      await install();
      await run(20);
      expect(row()?.status).toBe('installing');
      await run(12);
      expect(row()).toMatchObject({
        status: 'stopped',
        statusCode: 'services_down',
        statusMessage: expect.stringContaining('again and again'),
      });
      expect(world.events.map(({ type }) => type)).toEqual(['app_installation.failed']);
      expect(world.mails).toEqual([expect.objectContaining({ operation: 'install', inSwarm: true })]);
    });

    it('nothing is taken over while it is handed to Docker', async () => {
      world.swarms.hold = true;
      await install();
      await run(2);
      await expect(tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer))).rejects.toMatchObject(
        refused('APP_STORE_INSTALLATION_BUSY'),
      );
    });

    it('fails when Docker refuses the stack', async () => {
      world.swarms.next = { state: 'failed', error: 'invalid mount' };
      await install();
      await run(2);
      expect(row()).toMatchObject({ status: 'failed', statusCode: 'deploy_failed', statusMessage: 'invalid mount.' });
      expect(world.mails).toEqual([expect.objectContaining({ installationName: 'one', serviceName: 'shop' })]);
      expect(world.events.at(-1)?.type).toBe('app_installation.failed');
    });

    it('does not take containers that start over and over for running ones', async () => {
      world.swarms.crashing = true;
      await install();
      await run(20);
      expect(row()?.status).toBe('installing');
      await run(70);
      expect(lastOperation()?.status).toBe('succeeded');
    });

    it('refuses templates for servers, names that are taken and swarms of others', async () => {
      world.template(manifest('1.0.0', '', 'single').replace('targets: [server, swarm]\n', ''), compose('1'));
      await expect(install({ app: 'single' })).rejects.toMatchObject(refused('APP_STORE_TARGET_UNSUPPORTED'));
      await install();
      await expect(install()).rejects.toMatchObject(refused('APP_STORE_NAME_TAKEN'));

      const stranger = { userId: 'user-2' };

      for (const call of [
        () => t.service.overview(SWARM, stranger),
        () => t.service.get(SWARM, row()?.id as string, stranger),
        () => t.service.remove(SWARM, row()?.id as string, {}, stranger),
        () => t.service.setWebEntry(SWARM, { mode: 'single', servers: [] }, stranger),
      ]) {
        await expect(tenant(call as never)).rejects.toMatchObject({ status: 404 });
      }
    });

    it('uses the compose file for swarms when there is one', async () => {
      world.template(manifest('1.0.0', '', 'own'), compose('server'), compose('swarm'));
      await install({ app: 'own' });
      await run();
      expect(servicesOf([...world.swarms.stacks.values()][0].composeYaml)['web'].image).toBe('acme/shop:swarm');
    });
  });

  describe('without the store', () => {
    it('keeps applications, refuses changes and still removes them', async () => {
      await install();
      await run();
      entry.modules = ['container-manager'];

      await expect(install({ name: 'two' })).rejects.toMatchObject(refused('APP_STORE_SWARM_STORE_MISSING'));

      const id = row()?.id as string;

      await expect(tenant(() => t.service.redeploy(SWARM, id, customer))).rejects.toMatchObject(
        refused('APP_STORE_SWARM_STORE_MISSING'),
      );
      expect((await tenant(() => t.service.overview(SWARM, customer))).blocker).toBe('store_missing');
      await tenant(() => t.service.remove(SWARM, id, {}, customer));
      await run(2);
      expect(world.installationRows.size).toBe(0);
      expect(world.swarms.stacks.size).toBe(0);
    });

    it('a suspended server blocks customers, not staff', async () => {
      entry.item.suspendedAt = new Date();
      expect((await tenant(() => t.service.overview(SWARM, customer))).blocker).toBe('suspended');
      expect((await tenant(() => t.service.overview(SWARM, { asAdmin: true }))).blocker).toBeNull();
    });
  });

  describe('update', () => {
    const update = () =>
      tenant(() => t.service.update(SWARM, row()?.id as string, { version: '1.1.0' } as never, customer));

    beforeEach(async () => {
      await install({ values: { GREETING: 'hi' } });
      await run();
    });

    it('runs the steps in the running service, before and after', async () => {
      await update();
      await run();
      expect(row()).toMatchObject({ status: 'running', version: '1.1.0', previousVersion: '1.0.0' });
      expect(world.swarms.commands).toEqual(['as-one_web: dump --all', 'as-one_web: migrate']);
    });

    it('goes back to the version before when the new one does not get running', async () => {
      const before = { ...[...world.swarms.stacks.values()][0] };

      world.swarms.broken = ['acme/shop:2'];
      await update();
      await run(90);
      expect(row()).toMatchObject({ version: '1.0.0', status: 'degraded', statusCode: 'rolled_back' });
      expect(row()?.statusMessage).toContain('web is not running');
      expect(lastOperation()).toMatchObject({ status: 'failed', errorCode: 'rolled_back' });

      const after = [...world.swarms.stacks.values()][0];

      expect([after.composeYaml, after.env]).toEqual([before.composeYaml, before.env]);

      // The next look at what runs clears the message.
      await tenant(() => t.swarmRunner.collectTenant());
      expect(row()).toMatchObject({ status: 'running', statusCode: null });
    });

    it('goes back much earlier when the new version ends over and over', async () => {
      world.swarms.exiting = ['acme/shop:2'];
      await update();

      const start = Date.now();

      while (row()?.status !== 'degraded' && Date.now() - start < 900_000) await run(1);

      expect(Date.now() - start).toBeLessThan(200_000);
      expect(row()).toMatchObject({ version: '1.0.0', statusCode: 'rolled_back' });
      expect(row()?.statusMessage).toContain('web ends with an error again and again');
      // That it runs again does not make the update a success.
      await tenant(() => t.swarmRunner.collectTenant());
      expect(row()?.status).toBe('running');
      expect(world.resolved).toEqual([]);
    });

    describe('that only waits for its containers', () => {
      const secret = () => row()?.values?.['SECRET'];

      beforeEach(async () => {
        world.template(
          manifest('1.2.0').replace(
            'ports:',
            '  - { key: TOKEN, secret: true, generate: { length: 24, charset: hex } }\nports:',
          ),
          compose('3').replace('GREETING:', 'TOKEN: "${TOKEN}", GREETING:'),
        );
        world.swarms.broken = ['acme/shop:3'];
        await tenant(() => t.service.update(SWARM, row()?.id as string, { version: '1.2.0' } as never, customer));
        await run(3);
        expect(row()).toMatchObject({ status: 'updating', version: '1.0.0' });
      });

      it('goes on with changed settings, and with the secrets it has generated', async () => {
        const [stack] = [...world.swarms.stacks.values()];
        const before = secret();
        const token = /TOKEN='([0-9a-f]+)'/.exec(stack.env)?.[1];

        expect(token).toBeTruthy();
        expect((await tenant(() => t.service.overview(SWARM, customer))).installations[0].pendingOperation).toEqual(
          expect.objectContaining({ kind: 'update', settling: true }),
        );
        await tenant(() =>
          t.service.change(SWARM, row()?.id as string, { values: { GREETING: 'ho' } } as never, customer),
        );
        world.swarms.broken = [];
        await run();
        expect(row()).toMatchObject({ status: 'running', version: '1.2.0', previousVersion: '1.0.0' });
        expect(row()?.values).toMatchObject({ GREETING: 'ho', TOKEN: token, SECRET: before });
        expect(
          [...world.operationRows.values()].map(({ kind, status, errorCode }) => [kind, status, errorCode]),
        ).toEqual([
          ['install', 'succeeded', null],
          ['update', 'failed', 'replaced'],
          ['update', 'succeeded', null],
        ]);
      });

      it('goes back to the version before with changed settings that do not help', async () => {
        const [compose1] = [row()?.composeYaml];

        await tenant(() =>
          t.service.change(SWARM, row()?.id as string, { values: { GREETING: 'ho' } } as never, customer),
        );
        await run(90);
        expect(row()).toMatchObject({ version: '1.0.0', statusCode: 'rolled_back' });
        expect([...world.swarms.stacks.values()][0].composeYaml).toBe(compose1);
      });

      it('can be removed', async () => {
        await tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer));
        await run();
        expect(world.installationRows.size).toBe(0);
        expect(world.swarms.stacks.size).toBe(0);
      });
    });

    it('changes nothing when a step before the update fails', async () => {
      const { revision } = [...world.swarms.stacks.values()][0];

      world.swarms.commandCode = 1;
      await update();
      await run();
      expect(row()).toMatchObject({ version: '1.0.0', statusCode: 'step_failed' });
      expect([...world.swarms.stacks.values()][0].revision).toBe(revision);
    });

    it('refuses older versions and a second change at the same time', async () => {
      await expect(
        tenant(() => t.service.update(SWARM, row()?.id as string, { version: '1.0.0' } as never, customer)),
      ).rejects.toMatchObject(refused('APP_STORE_UPDATE_NOT_ALLOWED'));
      await update();
      await expect(tenant(() => t.service.redeploy(SWARM, row()?.id as string, customer))).rejects.toMatchObject(
        refused('APP_STORE_INSTALLATION_BUSY'),
      );
    });
  });

  it('uses an installation of the same swarm as dependency, and no other', async () => {
    world.template(
      manifest(
        '1.0.0',
        `dependencies:
  - name: cache
    app: shop
    bundled: { services: [cache] }
    provides:
      HOST: { bundled: "\${host.cache}", app: "\${install.project}" }
`,
        'big',
      ),
      `${compose('1')}  cache:\n    image: acme/cache:1\n`,
    );
    await install();
    await run();

    const use = (installationId: string, name: string) =>
      install({ app: 'big', name, dependencies: { cache: { mode: 'app', installationId } } });

    await use(row()?.id as string, 'two');
    await run();

    const stack = world.swarms.stacks.get(row('two')?.id as string);

    expect(Object.keys(servicesOf(stack?.composeYaml ?? ''))).toEqual(['web']);
    expect(stack?.composeYaml).toContain('as-one_default');

    const local = await tenant(() =>
      t.installations.create({
        name: 'local',
        app: 'shop',
        status: 'running',
        subscriptionItemId: entry.item.id,
        bindings: row()?.bindings,
      } as never),
    );

    await expect(use(local.id, 'three')).rejects.toMatchObject({ message: expect.stringContaining('of this swarm') });
  });

  it('one swarm that does not answer does not hold up the others', async () => {
    const away = '00000000-0000-4000-8000-00000000dead';

    jest.useRealTimers();
    world.swarm([entry], { id: away, name: 'away' });
    await tenant(() =>
      t.service.create(
        SWARM,
        { repositoryId: REPOSITORY, app: 'shop', version: '1.0.0', name: 'here' } as never,
        customer,
      ),
    );

    const here = lastOperation();
    const deploy = world.swarms.deployOwned.bind(world.swarms);
    let answer: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => (answer = resolve));

    // First in the queue.
    world.operationRows.clear();
    await tenant(() =>
      t.changes.begin({
        swarmId: away,
        installationId: randomUUID(),
        create: { ...row('here'), name: 'there', project: 'as-there' },
        operation: { kind: 'install', params: {}, progress: {}, actorUserId: null, asAdmin: true },
      }),
    );
    world.operationRows.set(here?.id as string, here as never);

    world.swarms.deployOwned = async (swarmId, ...rest) => {
      if (swarmId === away) await waiting;

      return await deploy(swarmId, ...rest);
    };

    const round = tenant(() => t.swarmRunner.advanceAll());

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(row('here')?.status).toBe('installing');
    expect(row('there')?.status).toBe('queued');
    // The next round does not begin with it again, and asks for another one.
    expect(await tenant(() => t.swarmRunner.advanceAll())).toBe(true);
    answer();
    await round;
    expect(row('there')?.status).toBe('installing');
  });

  it('follows what was queued until it is finished, for every tenant', async () => {
    jest.mocked(t.swarmRunner.kick).mockRestore();

    const advance = jest.spyOn(t.swarmRunner, 'advanceAll').mockResolvedValue(true);

    await tenant(async () => t.swarmRunner.kick());
    await runWithTenantId('other', async () => t.swarmRunner.kick());
    await tenant(async () => t.swarmRunner.kick());
    await jest.advanceTimersByTimeAsync(0);
    // The first tenant was asked again while it was busy.
    expect(advance).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(advance).toHaveBeenCalledTimes(5);
    advance.mockResolvedValue(false);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(advance).toHaveBeenCalledTimes(7);
  });

  it('a redeploy starts new containers', async () => {
    await install();
    await run();
    await tenant(() => t.service.redeploy(SWARM, row()?.id as string, customer));
    await run();
    expect(world.swarms.restarted).toBe(1);
    expect(row()?.status).toBe('running');
  });

  describe('remove', () => {
    const remove = (dto: object) => tenant(() => t.service.remove(SWARM, row()?.id as string, dto as never, customer));

    beforeEach(async () => {
      world.swarms.volumes = ['v1', 'v2'];
      await install();
      await run();
    });

    it('keeps the data unless its deletion is confirmed with the name', async () => {
      await expect(remove({ deleteData: true })).rejects.toMatchObject(refused('APP_STORE_CONFIRM_NAME'));
      await remove({});
      await run(2);
      expect(world.installationRows.size).toBe(0);
      expect(world.swarms.deleted).toEqual([]);
      expect(world.events.map(({ type }) => type)).toContain('app_installation.uninstalled');
    });

    it('says what keeps the stack from being removed, and goes on when that is over', async () => {
      const stack = [...world.swarms.stacks.values()][0]!;

      world.swarms.hold = true;
      await remove({});
      await run(2);
      Object.assign(stack, { state: 'removing', error: 'The stack has services that do not belong to it' });
      await run(2);
      expect(row()).toMatchObject({
        status: 'removing',
        statusCode: null,
        statusMessage: 'The stack has services that do not belong to it.',
      });
      world.swarms.hold = false;
      await run(2);
      expect(world.installationRows.size).toBe(0);
    });

    it('deletes the data, and finds it again when the deletion has to be repeated', async () => {
      world.swarms.deleteError = new Error('b is off');
      await remove({ deleteData: true, confirm: 'one' });
      await run(20);
      expect(row()).toMatchObject({ statusCode: 'data_not_deleted' });
      expect(world.swarms.stacks.size).toBe(0);

      const failures = world.events.filter(({ type }) => type === 'app_installation.failed').length;

      // Nothing of it runs any more: the status job neither takes the hint away nor reports it again.
      await tenant(() => t.swarmRunner.collectTenant());
      expect(row()).toMatchObject({ statusCode: 'data_not_deleted' });
      expect(world.events.filter(({ type }) => type === 'app_installation.failed')).toHaveLength(failures);
      world.swarms.deleteError = null;
      await remove({ deleteData: true, confirm: 'one' });
      await run(2);
      expect(world.swarms.deleted).toEqual(['v1', 'v2']);
      expect(world.installationRows.size).toBe(0);
    });

    it('refuses while another application uses it', async () => {
      await tenant(() =>
        t.installations.create({
          name: 'two',
          swarmId: SWARM,
          bindings: {
            ports: {},
            http: {},
            dependencies: { cache: { mode: 'app', installationId: row()?.id } },
            networks: [],
          },
        } as never),
      );
      await expect(remove({})).rejects.toMatchObject(refused('APP_STORE_DEPENDENCY_IN_USE'));
    });
  });

  it('looks again as soon as the swarm is active, without reporting what is still on its way', async () => {
    const swarm = () => world.swarms.infos.get(SWARM) as { state: string };
    const reconcile = async (after: number) => {
      jest.setSystemTime(Date.now() + after);
      await tenant(() => t.swarmRunner.reconcileTenant());
    };

    await install();
    await install({ name: 'two' });
    await run();
    swarm().state = 'degraded';
    world.swarms.down = ['as-one', 'as-two'];
    await tenant(() => t.swarmRunner.collectTenant());
    expect([row()?.status, row('two')?.status]).toEqual(['stopped', 'stopped']);
    world.events = [];
    world.swarms.down = ['as-two'];
    await reconcile(30_000);
    expect(row()?.status).toBe('stopped');

    swarm().state = 'active';
    await reconcile(30_000);
    expect([row()?.status, row('two')?.status]).toEqual(['running', 'stopped']);
    expect(world.events.filter(({ type }) => type === 'app_installation.failed')).toEqual([]);

    world.swarms.down = [];
    await reconcile(30_000);
    expect(row('two')?.status).toBe('running');
  });

  it('does not report applications while nobody can manage their swarm, and looks again once somebody can', async () => {
    const swarm = () => world.swarms.infos.get(SWARM) as { state: string };
    const reconcile = async (after: number) => {
      jest.setSystemTime(Date.now() + after);
      await tenant(() => t.swarmRunner.reconcileTenant());
    };
    const failures = () => world.events.filter(({ type }) => type === 'app_installation.failed').length;

    await install();
    await install({ name: 'two' });
    await run();
    world.events = [];
    swarm().state = 'unreachable';
    world.swarms.answers = false;
    await reconcile(30_000);
    await tenant(() => t.swarmRunner.collectTenant());
    expect([row()?.statusCode, row('two')?.statusCode]).toEqual(['waiting_swarm', 'waiting_swarm']);
    expect(failures()).toBe(0);

    // A manager is still missing: the swarm works, but is not active yet.
    world.swarms.answers = true;
    swarm().state = 'degraded';
    world.swarms.down = ['as-two'];
    await reconcile(30_000);
    expect([row()?.status, row('two')?.statusCode]).toEqual(['running', 'waiting_swarm']);
    await tenant(() => t.swarmRunner.collectTenant());
    expect(row('two')?.statusCode).toBe('waiting_swarm');
    expect(failures()).toBe(0);

    // It does not come back: now it is a problem of its own.
    jest.setSystemTime(Date.now() + 4 * 60_000);
    await tenant(() => t.swarmRunner.collectTenant());
    expect(row('two')?.status).toBe('stopped');
    expect(failures()).toBe(1);
  });

  it('counts no containers on servers that do not answer, and waits while Docker may only not know better', async () => {
    const swarm = () => world.swarms.infos.get(SWARM) as { state: string };
    const collect = async () => await tenant(() => t.swarmRunner.collectTenant());
    const failures = () => world.events.filter(({ type }) => type === 'app_installation.failed').length;

    await install();
    await run();
    world.events = [];
    // The leader has changed: nothing is known yet.
    world.swarms.away = 'unknown';
    await collect();
    expect([row()?.status, failures()]).toEqual(['running', 0]);

    // After an outage of the managers, Docker takes servers for down that only have to find the new leader.
    swarm().state = 'unreachable';
    await tenant(() => t.swarmRunner.reconcileTenant());
    swarm().state = 'degraded';
    world.swarms.away = 'down';
    await tenant(() => t.swarmRunner.reconcileTenant());
    await collect();
    expect([row()?.status, failures()]).toEqual(['running', 0]);

    jest.setSystemTime(Date.now() + 4 * 60_000);
    await collect();
    expect(row()).toMatchObject({ status: 'stopped', statusCode: 'services_down', runningCount: 0 });
    expect(failures()).toBe(1);

    // What was not running is not taken for it because Docker still counts it.
    world.swarms.away = 'unknown';
    await collect();
    expect(row()?.status).toBe('stopped');
    world.swarms.away = null;
    await collect();
    expect(row()?.status).toBe('running');
  });

  it('applications of a dissolved swarm go with their records', async () => {
    await install();
    await run();
    world.swarms.infos.clear();
    await tenant(() => t.swarmRunner.reconcileTenant());
    expect(world.installationRows.size).toBe(0);
  });

  describe('web addresses', () => {
    const http = { web: { enabled: true, kind: 'custom', fqdn: 'shop.example.com' } };

    beforeEach(async () => {
      await ingressOn(entry);
    });

    it('need an entry server with the store', async () => {
      await expect(install({ http })).rejects.toMatchObject(refused('APP_STORE_SWARM_ENTRY_MISSING'));
      await expect(choose(other)).rejects.toMatchObject(
        refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'store_missing' }),
      );
      await install();
      expect(row()?.bindings.http['web'].enabled).toBe(false);
    });

    it('lead to the services through a gateway beside the ingress of the server', async () => {
      await choose(entry);
      await install({ http });
      await run();

      const { composeYaml } = gateway(entry) ?? { composeYaml: '' };

      expect(composeYaml).toContain('Host(`shop.example.com`)');
      expect(servicesOf(composeYaml)['decabill-web-gateway'].image).toBe('traefik:v3.8.3');
      expect(row()).toMatchObject({ status: 'running', webServer: { itemId: entry.item.id } });
      expect((await tenant(() => t.service.overview(SWARM, customer))).webEntry).toMatchObject({
        mode: 'single',
        servers: [{ itemId: entry.item.id, state: 'ready', problem: null }],
        hostnames: [{ fqdn: 'shop.example.com', installationName: 'one' }],
      });

      await tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer));
      await run(2);
      expect(entry.projects.size).toBe(0);
      expect(world.swarms.networks.size).toBe(0);
      expect(world.cleanupRows.size).toBe(0);
      expect(world.names.size).toBe(0);
    });

    it('a name is used once on the server, whether by the server itself or a swarm', async () => {
      await tenant(() =>
        t.installations.create({
          name: 'local',
          subscriptionId: entry.item.subscriptionId,
          subscriptionItemId: entry.item.id,
          bindings: { ports: {}, http, dependencies: {}, networks: [] },
        } as never),
      );
      await choose(entry);
      await expect(install({ http })).rejects.toMatchObject({ message: expect.stringContaining('already used') });
    });

    it('of a swarm are taken for the server as well', async () => {
      await choose(entry);
      await install({ http });

      const service = await tenant(() => t.swarmAccess.find(SWARM)).then((context) =>
        tenant(() => t.swarmAccess.entryService(context as never)),
      );

      await expect(
        tenant(() =>
          t.planner.buildBindings(
            (world.templates.get('shop@1.0.0') as { manifest: never }).manifest,
            { http } as never,
            service,
            customer,
          ),
        ),
      ).rejects.toMatchObject({ message: expect.stringContaining('already used') });
    });

    it('hostnames cannot bring rules of their own', async () => {
      await choose(entry);

      for (const fqdn of [
        'a.example.com`) || Host(`b.example.com',
        'a.example.com\n',
        '*.example.com',
        'a b.example',
      ]) {
        const result = await install({ http: { web: { ...http.web, fqdn } } }).catch(() => null);

        expect(result?.bindings.http['web'].fqdn ?? 'a.example.com').toBe('a.example.com');
      }
    });

    it('report a gateway that does not run', async () => {
      await choose(entry);
      await install({ http });
      await run();
      (gateway(entry) as { state: string }).state = 'exited';
      await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));
      expect(row()?.webError).toContain('does not run (exited)');
      await tenant(() => t.swarmRunner.collectTenant());
      expect(row()).toMatchObject({
        status: 'degraded',
        statusCode: 'web_entry_problem',
        statusMessage: expect.stringContaining('exited'),
      });
      (gateway(entry) as { state: string }).state = 'running';
      await tenant(() => t.webEntry.reconcile(Date.now() + 1_200_000));
      expect(world.entryRows.get(SWARM)).toMatchObject({ state: 'ready', problem: null, error: null });
    });

    it('a server that is switched off is reported, with everything nobody reaches any more, and its return as well', async () => {
      const node = () => (world.swarms.infos.get(SWARM) as { nodes: Array<{ state: string }> }).nodes[0];
      const web = async () => (await tenant(() => t.service.overview(SWARM, customer))).webEntry.servers[0];

      await choose(entry);
      await install({ http });
      await install({ name: 'two', http: { web: { enabled: true, kind: 'custom', fqdn: 'two.example.net' } } });
      await install({ name: 'three', http: { web: { enabled: false } } });
      await run();
      world.events = [];
      node().state = 'unreachable';
      entry.reachable = false;
      world.swarms.down = ['as-two'];
      expect(await web()).toMatchObject({ state: 'problem', problem: 'unreachable' });
      jest.setSystemTime(Date.now() + 600_000);
      await tenant(() => t.swarmRunner.reconcileTenant());

      expect(row()).toMatchObject({
        status: 'degraded',
        statusCode: 'web_entry_problem',
        statusMessage: expect.stringContaining('cannot be reached'),
      });
      expect(row('two')).toMatchObject({ status: 'stopped', statusCode: 'services_down', runningCount: 0 });
      expect(row('three')).toMatchObject({ status: 'running' });
      expect(world.events.map(({ type, data }) => [type, data.name, data.operation, data.swarmId])).toEqual([
        ['app_installation.failed', 'one', 'status', SWARM],
        ['app_installation.failed', 'two', 'status', SWARM],
      ]);
      expect(world.mails).toEqual([
        expect.objectContaining({
          installationName: 'one, two',
          serviceName: 'shop',
          operation: 'status',
          inSwarm: true,
        }),
      ]);

      await expect(choose(null)).rejects.toMatchObject(refused('APP_STORE_SWARM_ENTRY_NAMES'));
      node().state = 'ready';
      entry.reachable = true;
      world.swarms.down = [];
      // At once: a server that is back does not wait for the next regular look.
      jest.setSystemTime(Date.now() + 1_000);
      await tenant(() => t.swarmRunner.reconcileTenant());
      expect(await web()).toMatchObject({ state: 'ready', problem: null });
      expect([row(), row('two')]).toEqual([
        expect.objectContaining({ status: 'running', statusCode: null, webError: null }),
        expect.objectContaining({ status: 'running', runningCount: 1 }),
      ]);
      expect(world.resolved).toEqual([
        `app_installation.failed:${row()?.id}`,
        `app_installation.failed:${row('two')?.id}`,
      ]);
      expect(world.mails).toHaveLength(1);
    });

    it('a server that cannot be reached cannot be chosen', async () => {
      (world.swarms.infos.get(SWARM) as { nodes: Array<{ state: string }> }).nodes[0].state = 'unreachable';
      await expect(choose(entry)).rejects.toMatchObject(
        refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'unreachable' }),
      );
    });

    it('a server that left is reported, not replaced', async () => {
      await choose(entry);
      await install({ http });
      await run();
      world.swarm([other, world.server('c')]);
      await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));

      const overview = await tenant(() => t.service.overview(SWARM, customer));

      expect(overview.webEntry.servers).toEqual([
        expect.objectContaining({ itemId: entry.item.id, state: 'problem', problem: 'left_swarm' }),
      ]);
    });

    describe('on another entry server', () => {
      let next: Server;

      beforeEach(async () => {
        next = world.server('c', ['application-store', 'container-manager', 'dns-manager']);
        entry.modules.push('dns-manager');
        world.swarm([entry, other, next]);
        await ingressOn(next);
        world.grants = {
          [entry.item.subscriptionId]: [{ id: 'g1', root: 'example.com', writable: true }],
          [next.item.subscriptionId]: [{ id: 'g2', root: 'example.com', writable: true }],
        };
        await choose(entry);
        await install({ http: { web: { enabled: true, kind: 'dns', grantId: 'g1', recordName: 'shop' } } });
        await install({ name: 'two', http: { web: { enabled: true, kind: 'random' } } });
        await run();
      });

      it('records, random addresses and routes move, the former server is cleaned up', async () => {
        expect(world.records).toEqual([expect.objectContaining({ name: 'shop.example.com', content: '203.0.113.1' })]);
        await choose(next);
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());

        expect(world.records).toEqual([
          expect.objectContaining({
            name: 'shop.example.com',
            content: '203.0.113.3',
            subscriptionId: next.item.subscriptionId,
          }),
        ]);
        expect(world.leases).toEqual([
          expect.objectContaining({ itemId: next.item.id, dnsRecordRef: 'calm-fox-1=203.0.113.3' }),
        ]);
        expect(gateway(entry)).toBeUndefined();
        expect(gateway(next, 'two')?.composeYaml).toContain('calm-fox-1.apps.example');
        expect(world.entryRows.get(SWARM)).toMatchObject({ state: 'ready', follow: [] });
        expect(world.cleanupRows.size).toBe(0);
        expect(row()?.webServer?.itemId).toBe(next.item.id);
      });

      it('an application that waits is prepared again for the new server', async () => {
        world.swarms.next = { state: 'blocked', error: 'b is off' };
        await tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer));
        await run(2);
        await install({ name: 'three', http: { web: { enabled: true, kind: 'service' } } });
        await run(2);
        expect(row('three')?.status).toBe('waiting');
        world.swarms.next = {};
        await choose(next);
        await run();
        expect(row('three')).toMatchObject({ status: 'running', routes: [{ fqdn: expect.stringMatching(/^c\./) }] });
        expect(gateway(next, 'three')?.composeYaml).toContain('Host(`c.');
      });

      it('what only waits for its containers is prepared again as well, an update with its own addresses', async () => {
        world.swarms.broken = ['acme/shop:1', 'acme/shop:2'];
        await install({ name: 'three', http: { web: { enabled: true, kind: 'service' } } });
        await tenant(() => t.service.update(SWARM, row()?.id as string, { version: '1.1.0' } as never, customer));
        await run(3);
        expect([row()?.status, row('three')?.status]).toEqual(['updating', 'installing']);
        await choose(next);
        world.swarms.broken = [];
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());
        await run();
        expect(row()).toMatchObject({ status: 'running', version: '1.1.0', webServer: { itemId: next.item.id } });
        expect(row()?.bindings.http['web']).toMatchObject({ grantId: 'g2', fqdn: 'shop.example.com' });
        expect(row('three')).toMatchObject({ status: 'running', routes: [{ fqdn: expect.stringMatching(/^c\./) }] });
        // The step before the update was done once.
        expect(world.swarms.commands).toEqual(['as-one_web: dump --all', 'as-one_web: migrate']);
      });

      it('a name whose domain is not there keeps everything as it is', async () => {
        world.grants[next.item.subscriptionId] = [];
        await expect(choose(next)).rejects.toMatchObject(
          refused('APP_STORE_SWARM_ENTRY_NAMES', {
            hostnames: [expect.objectContaining({ fqdn: 'shop.example.com', reasonCode: 'domain_missing' })],
          }),
        );
        expect(world.entryRows.get(SWARM)?.servers[0].itemId).toBe(entry.item.id);
        expect(row()?.bindings.http['web']).toMatchObject({ grantId: 'g1' });
      });

      it('a former server that is off is cleaned up later', async () => {
        entry.reachable = false;
        await choose(next);
        await run(2);
        await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));
        expect([...world.cleanupRows.values()].map(({ kind, itemId }) => [kind, itemId])).toEqual([
          ['gateway', entry.item.id],
          ['gateway', entry.item.id],
        ]);
        entry.reachable = true;
        await tenant(() => t.webEntry.reconcile(Date.now() + 1_200_000));
        expect(world.cleanupRows.size).toBe(0);
        expect(gateway(entry)).toBeUndefined();
      });

      it('nothing leads to a server that is deleted', async () => {
        await tenant(() => t.webEntry.serverGoes(entry.item.subscriptionId));
        expect(world.records).toEqual([]);
        expect(world.leases).toEqual([expect.objectContaining({ dnsRecordRef: null })]);
      });
    });
  });
});
