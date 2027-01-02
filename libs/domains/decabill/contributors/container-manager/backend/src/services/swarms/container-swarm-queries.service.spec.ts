import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, COMPOSE, NETWORK, USER } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmQueriesService', () => {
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

  it('keeps swarms, servers and networks of other customers apart', async () => {
    const a = world.host('a');
    const swarm = await create([world.assign(a, 'manager')]);
    const stranger = { userId: 'user-2', actorUserId: 'user-2' };

    await expect(tenant(() => t.queries.get(swarm.id, stranger))).rejects.toMatchObject({ status: 404 });
    await expect(tenant(() => t.lifecycle.dissolve(swarm.id, { force: true }, stranger))).rejects.toMatchObject({
      status: 404,
    });
    await expect(tenant(() => t.queries.forService(a.subscriptionId, a.id, stranger))).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      tenant(() => t.lifecycle.create({ name: 'x', networkId: NETWORK, nodes: [] }, stranger)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      tenant(() => t.swarmNodes.addNodes(swarm.id, [world.assign(a, 'worker')], actor)),
    ).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_SERVICE_TAKEN' },
    });
    await expect(tenant(() => t.queries.get(swarm.id, { asAdmin: true }))).resolves.toMatchObject({ userId: USER });
  });

  it('shows the pages once both add-ons are available or a swarm exists', async () => {
    expect(await tenant(() => t.queries.isVisible(USER))).toBe(false);
    t.offering.findAvailableModuleKeys.mockImplementation(async (_user, keys) => keys);
    expect(await tenant(() => t.queries.isVisible(USER))).toBe(true);
  });

  it('claims the ports of the swarm on its servers and refuses taken ones', async () => {
    const { id, hosts } = await running(1, 1);
    const hostId = hosts[1]?.id as string;

    expect(await tenant(() => t.queries.portClaims(hostId))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 2377 }),
        expect.objectContaining({ from: 4789, protocol: 'udp' }),
      ]),
    );
    expect(await tenant(() => t.queries.swarmOfService({ itemId: hostId }))).toMatchObject({ name: 'shop' });

    t.claims.set(hostId, [{ protocol: 'tcp', from: 8080, to: 8080, label: 'Nextcloud' }]);
    await expect(
      tenant(() => t.stackActions.createStack(id, { name: 'web', composeYaml: COMPOSE }, actor)),
    ).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_PORT_IN_USE', message: 'Port 8080/tcp is used by Nextcloud' },
    });
  });
});
