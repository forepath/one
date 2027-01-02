import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmLifecycleService', () => {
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

  it('dissolves: workers first, and only by force without a dead server', async () => {
    const { id, hosts } = await running(1, 1);

    (hosts[1] as Host).up = false;
    await tenant(() => t.lifecycle.dissolve(id, {}, actor));
    await settle();
    expect((await get(id)).nodes).toMatchObject([{ reason: 'leave_failed' }]);
    await expect(tenant(() => t.lifecycle.update(id, { name: 'other' }, actor))).rejects.toMatchObject({ status: 409 });

    await tenant(() => t.lifecycle.dissolve(id, { force: true }, actor));
    await settle();
    await expect(get(id)).rejects.toMatchObject({ status: 404 });
    expect(world.uses.size).toBe(0);
  });
});
