import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmManagersService: swarm services', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  /** Runs passes until nothing is scheduled any more. */
  const settle = async (ms = 30_000) => {
    await jest.advanceTimersByTimeAsync(ms);
  };
  const create = async (nodes: Array<ReturnType<World['assign']>>) =>
    await tenant(() => t.lifecycle.create({ name: 'shop', networkId: NETWORK, nodes }, actor));
  const get = async (id: string) => await tenant(() => t.queries.get(id, actor));
  const states = async (id: string) => (await get(id)).nodes.map((node) => node.state);

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const swarm = await create(hosts.map((host, index) => world.assign(host, index < managers ? 'manager' : 'worker')));

    await settle();
    expect(await states(swarm.id)).toEqual(hosts.map(() => 'ready'));
    world.log = [];
    world.notices = [];

    return { id: swarm.id, hosts, nodes: (await get(swarm.id)).nodes };
  }

  it('says once that the managers lost their majority', async () => {
    const { id, hosts } = await running(3, 0);

    (hosts[0] as Host).up = false;
    (hosts[1] as Host).up = false;
    await tenant(() => t.reconcileJob.run());
    await tenant(() => t.reconcileJob.run());

    expect((await get(id)).state).toBe('unreachable');
    expect(world.notices).toEqual(['swarm_unreachable']);
    await expect(tenant(() => t.stackServices.listServices(id, actor))).rejects.toMatchObject({ status: 409 });
  });
});

describe('ContainerSwarmManagersService: managers of a swarm', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 20_000) => void (await jest.advanceTimersByTimeAsync(ms));
  const job = async () => {
    await tenant(() => t.reconcileJob.run());
    await settle();
  };
  const get = async (id: string) => await tenant(() => t.queries.get(id, actor));

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const { id } = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: hosts.map((host, index) => world.assign(host, index < managers ? 'manager' : 'worker')),
        },
        actor,
      ),
    );

    await settle(60_000);

    const ids = (await get(id)).nodes.map((node) => node.id);

    world.log.length = 0;
    world.notices.length = 0;
    world.changeRows.length = 0;

    return { id, hosts: hosts as [Host, Host, Host, Host], ids: ids as [string, string, string, string] };
  }

  describe('recovery', () => {
    it('closes the report of a lost majority whichever manager answers then, so the next loss is told again', async () => {
      const { id, hosts } = await running(3, 0);
      const open = () => [...world.openNotices].filter((notice) => notice.endsWith(' swarm_unreachable'));

      hosts[0].up = false;
      hosts[1].up = false;
      await job();
      expect(await get(id)).toMatchObject({ state: 'unreachable' });
      expect(open()).toHaveLength(1);

      // The server it was reported for stays away; the others are a majority.
      hosts[1].up = true;
      await job();
      expect(await get(id)).toMatchObject({ state: 'degraded' });
      expect(open()).toEqual([]);

      hosts[1].up = false;
      await job();
      expect(open()).toHaveLength(1);
      expect(world.notices.filter((notice) => notice === 'swarm_unreachable')).toHaveLength(2);
    });
  });
});
