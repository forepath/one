import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmNodesService: swarm services', () => {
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

  it('keeps the last manager and the last server', async () => {
    const { id, nodes } = await running(1, 1);
    const [manager, worker] = nodes.map((node) => node.id) as [string, string];

    await expect(tenant(() => t.swarmNodes.removeNode(id, manager, { force: true }, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_LAST_MANAGER' },
    });
    await expect(tenant(() => t.swarmNodes.updateNode(id, manager, { role: 'worker' }, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_LAST_MANAGER' },
    });

    await tenant(() => t.swarmNodes.removeNode(id, worker, {}, actor));
    await settle();
    await expect(tenant(() => t.swarmNodes.removeNode(id, manager, {}, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_IN_USE' },
    });
  });
});

describe('ContainerSwarmNodesService: managers of a swarm', () => {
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
  const refused = (code: string, more: object = {}) => ({ response: expect.objectContaining({ code, ...more }) });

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

  const demote = async (id: string, node: string) =>
    await tenant(() => t.swarmNodes.updateNode(id, node, { role: 'worker' }, actor));

  describe('demotion', () => {
    it('refuses whatever would cost the others their majority', async () => {
      const { id, hosts, ids } = await running(3, 0);

      world.demoted = 52;
      await demote(id, ids[0]);
      await settle();
      await expect(demote(id, ids[1])).rejects.toMatchObject(refused('CONTAINER_SWARM_MAJORITY'));
      await expect(tenant(() => t.swarmNodes.removeNode(id, ids[1], {}, actor))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_MAJORITY'),
      );

      world.demoted = null;
      await settle();
      hosts[2].up = false;
      await job();
      // Two managers are left and one of them is off: the swarm cannot be managed any more.
      expect((await get(id)).state).toBe('unreachable');
      await expect(demote(id, ids[2])).rejects.toMatchObject(refused('CONTAINER_SWARM_MANAGER_DOWN'));
    });
  });
});
