import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, COMPOSE, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmStartService', () => {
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

  it('stays planned without touching a server until two of them are ready, then starts on its own', async () => {
    const [a, b] = [world.host('a'), world.host('b', { missing: ['interconnect_missing'], member: false })];
    const swarm = await create([world.assign(a, 'manager'), world.assign(b, 'worker')]);
    const { id: stackId } = await tenant(() =>
      t.stackActions.createStack(swarm.id, { name: 'web', composeYaml: COMPOSE }, actor),
    );

    await settle();

    expect(world.log).toEqual([]);
    expect(t.interconnect.ensureMember).not.toHaveBeenCalled();
    expect(await get(swarm.id)).toMatchObject({
      state: 'planned',
      nodes: [
        { state: 'planned', reason: null },
        { state: 'waiting', reason: 'interconnect_missing' },
      ],
      stacks: [{ id: stackId, state: 'pending' }],
    });

    b.missing = [];
    await tenant(() => t.reconcileJob.run());
    await settle();
    await tenant(() => t.reconcileJob.run());
    await settle();

    expect(world.log).toEqual(['init', 'networks', 'join', 'deploy']);
    expect(await get(swarm.id)).toMatchObject({
      state: 'active',
      addressPool: '10.210.0.0/16',
      mtu: 1370,
      nodes: [
        { state: 'ready', role: 'manager' },
        { state: 'ready', role: 'worker' },
      ],
      stacks: [{ state: 'deployed' }],
    });
    expect(world.deployed[0]).toContain('com.docker.network.driver.mtu: "1420"');
    expect(world.uses.get(swarm.id)?.memberIds).toHaveLength(2);
    expect(world.notices).toEqual(['swarm_started']);
    expect(JSON.stringify([world.changeRows, world.published, [...world.swarmRows.values()]])).not.toContain('SWMTKN');
  });
});
