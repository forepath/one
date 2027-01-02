import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, COMPOSE, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';
import { ComposeUnavailableError } from '../../utils/compose/compose-unavailable-error.utils';

describe('ContainerSwarmStackDeployService: swarm services', () => {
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

  it('tries a stack again when no worker was free, instead of failing it', async () => {
    const { id } = await running(1, 1);

    jest.spyOn(t.files, 'run').mockRejectedValueOnce(new ComposeUnavailableError());
    world.stackRows.set('s1', {
      id: 's1',
      swarmId: id,
      name: 'web',
      composeYaml: COMPOSE,
      publishedPorts: [],
      state: 'pending',
      updatedAt: new Date(),
    } as never);
    await tenant(() => t.reconciler.reconcile(id));
    expect((await get(id)).stacks).toMatchObject([{ state: 'pending' }]);
    await tenant(() => t.reconcileJob.run());
    await settle();
    expect((await get(id)).stacks).toMatchObject([{ state: 'deployed' }]);
  });
});

describe('ContainerSwarmStackDeployService: stacks of add-ons in swarms', () => {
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
  const settle = async () => await jest.advanceTimersByTimeAsync(30_000);
  const start = async () => {
    const swarm = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: [world.assign(world.host('a'), 'manager'), world.assign(world.host('b'), 'worker')],
        },
        actor,
      ),
    );

    await settle();

    return swarm.id;
  };

  it('does not deploy stacks of customers any differently', async () => {
    const swarmId = await start();

    await tenant(() =>
      t.stackActions.createStack(
        swarmId,
        { name: 'own', composeYaml: 'services: { a: { image: b, security_opt: ["no-new-privileges:true"] } }' },
        actor,
      ),
    );
    await settle();
    expect(world.deployed.at(-1)).toContain('security_opt');
    expect(world.scripts.filter((script) => script.includes(' stack deploy')).join()).not.toContain('python3');
  });
});
