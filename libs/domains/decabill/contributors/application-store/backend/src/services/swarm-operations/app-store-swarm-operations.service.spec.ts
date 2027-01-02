import { servicesOf } from '../../testing/fake-swarms.testing';
import { compose, manifest, refused, type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, SWARM } from '../../testing/store-servers.testing';

describe('applications in swarms: installation', () => {
  let { world, entry, other, t, install, run, row, lastOperation } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, entry, other, t, install, run, row, lastOperation } = shopSwarm());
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
});
