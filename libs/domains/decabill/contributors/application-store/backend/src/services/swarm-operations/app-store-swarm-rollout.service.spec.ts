import { servicesOf } from '../../testing/fake-swarms.testing';
import { compose, manifest, refused, type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, SWARM } from '../../testing/store-servers.testing';

describe('applications in swarms: changes', () => {
  let { world, entry, t, install, run, row, lastOperation } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, entry, t, install, run, row, lastOperation } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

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
});
