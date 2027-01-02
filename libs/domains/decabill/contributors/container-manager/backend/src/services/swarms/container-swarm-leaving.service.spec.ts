import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { DockerNode, Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmLeavingService: swarm services', () => {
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

  it('drains a server before it leaves and replaces the join tokens', async () => {
    const { id, nodes, hosts } = await running(1, 2);

    (world.cluster[2] as DockerNode).tasks = 4;
    await tenant(() => t.swarmNodes.removeNode(id, nodes[2]?.id as string, {}, actor));
    expect(await states(id)).toEqual(['ready', 'ready', 'leaving']);
    await settle();

    expect(world.log).toEqual(['--availability drain', 'leave', 'rm', 'rotate']);
    expect(await states(id)).toEqual(['ready', 'ready']);
    expect(hosts[2]?.docker.state).toBe('inactive');
    expect(world.uses.get(id)?.memberIds).toEqual([hosts[0]?.id, hosts[1]?.id]);
  });
});

describe('ContainerSwarmLeavingService: managers of a swarm', () => {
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

  describe('demotion', () => {
    it('a manager only leaves after it lost its vote', async () => {
      const { id, ids } = await running(3, 0);

      world.demoted = 52;
      await tenant(() => t.swarmNodes.removeNode(id, ids[2], {}, actor));
      await settle();
      expect(world.log).not.toContain('leave');
      world.demoted = null;
      await settle();
      expect(world.log.slice(-3)).toEqual(['leave', 'rm', 'rotate']);
      expect((await get(id)).nodes).toHaveLength(2);
    });
  });
});
