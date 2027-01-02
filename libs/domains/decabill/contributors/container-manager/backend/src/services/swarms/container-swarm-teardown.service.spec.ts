import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmTeardownService', () => {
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

  it('hands over to a worker when the service of the only manager ends', async () => {
    const { id, hosts } = await running(1, 1);
    const done = tenant(() => t.teardown.leaveForTeardown(hosts[0]?.id as string));

    await settle();
    await done;

    expect(world.log).toEqual(expect.arrayContaining(['--role manager', '--availability drain', 'leave', 'rm']));
    expect(await get(id)).toMatchObject({ state: 'active', nodes: [{ role: 'manager', state: 'ready' }] });

    // The last server goes too: the definition stays.
    const last = tenant(() => t.teardown.leaveForTeardown(hosts[1]?.id as string));

    await settle();
    await last;
    expect(await get(id)).toMatchObject({ state: 'planned', nodes: [], addressPool: null });
  });
});
