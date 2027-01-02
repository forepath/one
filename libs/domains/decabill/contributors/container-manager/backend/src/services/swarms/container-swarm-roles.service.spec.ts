import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { DockerNode, Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmRolesService: swarm services', () => {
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

  it('applies roles, promotions first, and leaves `pause` alone', async () => {
    const { id, nodes } = await running(1, 1);
    const [first, second] = nodes.map((node) => node.id) as [string, string];

    (world.cluster[1] as DockerNode).availability = 'pause';
    await tenant(() => t.swarmNodes.updateNode(id, second, { role: 'manager' }, actor));
    await settle();
    await tenant(() => t.swarmNodes.updateNode(id, first, { role: 'worker', availability: 'drain' }, actor));
    await settle();

    expect(world.log).toEqual(['--role manager', '--availability drain', '--role worker']);
    expect((await get(id)).nodes.map((node) => node.actualRole)).toEqual(['worker', 'manager']);
  });
});

describe('ContainerSwarmRolesService: managers of a swarm', () => {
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
  const kinds = () => world.changeRows.map(({ kind, status }) => `${kind} ${status}`);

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
    it('is done once Docker has stopped the manager of the server, also after a restart of Decabill', async () => {
      const { id, ids } = await running(3, 0);

      world.demoted = 52;
      await demote(id, ids[0]);
      await settle();
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'manager' });
      expect(kinds()).toEqual(['node.update done']);

      t.stop();
      world.demoted = null;
      await job();
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'worker', reason: null });
      expect(kinds()).toEqual(['node.update done', 'node.changed done']);
    });

    it('makes a server that goes away in between a manager again until it is back', async () => {
      const { id, hosts, ids } = await running(3, 0);

      world.demoted = 255;
      await demote(id, ids[0]);
      await settle(1_000);
      hosts[0].up = false;
      await settle();
      expect(world.cluster[0]).toMatchObject({ role: 'manager' });
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'manager', state: 'unreachable' });

      hosts[0].up = true;
      (world.cluster[0] as DockerNode).voter = true;
      world.demoted = null;
      await job();
      expect(world.cluster[0]).toMatchObject({ role: 'worker', voter: false });
      expect((await get(id)).nodes[0]).toMatchObject({ actualRole: 'worker', state: 'ready' });
    });

    it('waits for the vote of a new manager that replaces the old one', async () => {
      const { id, ids } = await running(1, 1);

      await tenant(() => t.swarmNodes.updateNode(id, ids[1], { role: 'manager' }, actor));
      await settle();
      (world.cluster[1] as DockerNode).voter = false;
      await demote(id, ids[0]);
      await settle(5_000);
      expect(world.cluster[0]).toMatchObject({ role: 'manager', voter: true });

      (world.cluster[1] as DockerNode).voter = true;
      await settle();
      expect((await get(id)).nodes.map(({ actualRole }) => actualRole)).toEqual(['worker', 'manager']);
    });
  });
});
