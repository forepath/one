import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, COMPOSE, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmJoiningService', () => {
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

  it('waits until the servers run the traffic policy, however long that takes', async () => {
    const [a, b, c] = [world.host('a'), world.host('b'), world.host('c')];

    world.withoutPolicy = new Set([a.id, b.id, c.id]);
    const swarm = await create([world.assign(a, 'manager'), world.assign(b, 'worker')]);

    await tenant(() => t.stackActions.createStack(swarm.id, { name: 'web', composeYaml: COMPOSE }, actor));
    await settle(90_000);
    expect(world.log).toEqual([]);
    expect(await get(swarm.id)).toMatchObject({
      state: 'starting',
      nodes: [
        { state: 'waiting', reason: 'policy_pending' },
        { state: 'waiting', reason: 'policy_pending' },
      ],
    });

    // One server is not enough to start.
    world.withoutPolicy.delete(a.id);
    await settle(20_000);
    expect(world.log).toEqual([]);

    world.withoutPolicy.delete(b.id);
    await settle(60_000);
    expect(await states(swarm.id)).toEqual(['ready', 'ready']);
    expect((await get(swarm.id)).stacks).toMatchObject([{ state: 'deployed' }]);
    expect(world.log).toContain('deploy');

    // A third server that never gets the policy neither joins nor holds up the applications.
    await tenant(() => t.swarmNodes.addNodes(swarm.id, [world.assign(c, 'worker')], actor));
    await tenant(() =>
      t.stackActions.createStack(swarm.id, { name: 'two', composeYaml: 'services: { a: { image: b } }' }, actor),
    );
    await settle(60_000);
    expect(await get(swarm.id)).toMatchObject({
      nodes: [{ state: 'ready' }, { state: 'ready' }, { state: 'waiting', reason: 'policy_pending' }],
      stacks: [{ state: 'deployed' }, { state: 'deployed' }],
    });
    expect(world.log.filter((entry) => entry === 'join')).toHaveLength(1);

    // Later only the job looks again, once each time.
    await settle(600_000);
    expect(jest.getTimerCount()).toBe(0);

    const looks = jest.spyOn(t.interconnect, 'membersWithPolicy');

    for (let run = 0; run < 3; run += 1) {
      await tenant(() => t.reconcileJob.run());
      await settle(300_000);
    }

    expect(looks).toHaveBeenCalledTimes(3);
    world.withoutPolicy.clear();
    await tenant(() => t.reconcileJob.run());
    await settle();
    expect(await states(swarm.id)).toEqual(['ready', 'ready', 'ready']);
  });

  it('never touches a foreign swarm and refuses the nftables backend', async () => {
    const a = world.host('a');
    const foreign = world.host('b', { docker: { state: 'active', nodeId: 'somebody', marker: null } });
    const nftables = world.host('c', { docker: { state: 'inactive', nodeId: null, marker: null, nftables: true } });
    const swarm = await create([
      world.assign(a, 'manager'),
      world.assign(foreign, 'worker'),
      world.assign(nftables, 'worker'),
    ]);

    await settle();
    await tenant(() => t.reconcileJob.run());

    expect(world.log).toEqual([]);
    expect((await get(swarm.id)).nodes.map((node) => node.reason)).toEqual([null, 'foreign_swarm', 'nftables_backend']);
    expect(world.notices).toEqual(['swarm_node_problem', 'swarm_node_problem']);
  });
});
