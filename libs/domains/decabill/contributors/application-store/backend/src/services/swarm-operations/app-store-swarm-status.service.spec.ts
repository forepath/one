import { randomUUID } from 'node:crypto';

import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, REPOSITORY, SWARM } from '../../testing/store-servers.testing';

describe('applications in swarms: status', () => {
  let { world, entry, t, install, run, row, lastOperation } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, entry, t, install, run, row, lastOperation } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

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
});
