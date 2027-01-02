import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmNodeSyncService: swarm services', () => {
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

  it('reports a dead server, which can be removed by force', async () => {
    const { id, nodes, hosts } = await running(1, 2);

    (hosts[2] as Host).up = false;
    await tenant(() => t.reconcileJob.run());
    await tenant(() => t.reconcileJob.run());

    expect((await get(id)).state).toBe('degraded');
    expect(world.notices).toEqual(['swarm_node_problem']);

    await tenant(() => t.swarmNodes.removeNode(id, nodes[2]?.id as string, { force: true }, actor));
    await settle();
    expect(await states(id)).toEqual(['ready', 'ready']);
    expect(world.cluster).toHaveLength(2);

    // It comes back later, still in the swarm it was taken out of: cleaned up when it is used again.
    (hosts[2] as Host).up = true;
    await tenant(() => t.swarmNodes.addNodes(id, [world.assign(hosts[2] as Host, 'worker')], actor));
    await settle();
    expect(await states(id)).toEqual(['ready', 'ready', 'ready']);
    expect((await get(id)).state).toBe('active');
  });
});

describe('ContainerSwarmNodeSyncService: managers of a swarm', () => {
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
    it('gives servers that answered all the time a moment to reach the new leader before they count as down', async () => {
      const { id, hosts } = await running(3, 1);
      const reports = () => world.notices.filter((notice) => notice === 'swarm_node_problem').length;
      const states = async () => (await get(id)).nodes.map((node) => node.state);

      hosts[0].up = false;
      hosts[1].up = false;
      await job();

      const before = reports();

      hosts[0].up = true;
      hosts[1].up = true;
      world.shownDown.add(hosts[2]).add(hosts[3]);
      await job();
      expect(await states()).toEqual(['ready', 'ready', 'ready', 'ready']);

      world.shownDown.delete(hosts[2]);
      await settle(3 * 60_000);
      // One reached it in time, the other is really down.
      expect(await states()).toEqual(['ready', 'ready', 'ready', 'unreachable']);
      expect(reports()).toBe(before + 1);
      expect([...world.openNotices].filter((notice) => notice.endsWith(' swarm_node_problem'))).toHaveLength(1);
    });
  });
});
