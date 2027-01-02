import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmVolumeEffectsService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const pass = async () => {
    await tenant(() => t.reconciler.reconcile(id));
    await settle();
  };
  const get = async () => await tenant(() => t.queries.get(id, actor));
  const volumes = async () => await tenant(() => t.volumeActions.listVolumes(id, actor));
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
  /** Repeats a request with the confirmation of the refusal. */
  const confirmed = async (work: (confirm?: string) => Promise<unknown>) =>
    await tenant(() => work()).catch(async (error) => await tenant(() => work(error.response.confirm)));
  const code = (value: string) => ({ response: { code: `CONTAINER_SWARM_${value}` } });
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const pinnedTo = () =>
    world.cluster.filter((node) => node.labels.has(row().id)).map((node) => hosts.indexOf(node.host));
  const nodeId = async (host: number) =>
    (await get()).nodes.find((node) => node.itemId === hosts[host]?.id)?.id as string;

  /** A manager and two workers; the first worker gets the data. */
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    hosts = ['a', 'b', 'c'].map((name) => world.host(name));
    const swarm = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: hosts.map((host, index) => world.assign(host, index === 0 ? 'manager' : 'worker')),
        },
        actor,
      ),
    );

    id = swarm.id;
    await settle();
    world.log = [];
    world.notices = [];
    world.resolved = [];
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  /** The database runs and has data. */
  async function running() {
    await save(DB);
    await settle();
    Object.assign(directory(1), { data: 'filled', used: true, count: 4 });
    await pass();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
    world.log = [];
    world.notices = [];
  }

  describe('a server that goes', () => {
    it('keeps the pin while it is down: one notice, no second start, over when it returns', async () => {
      await running();
      (hosts[1] as Host).up = false;
      await pass();
      await pass();
      await pass();

      expect(await volumes()).toMatchObject([{ state: 'waiting', reason: 'server_down', itemId: hosts[1]?.id }]);
      expect(world.notices.filter((notice) => notice.startsWith('swarm_volume'))).toEqual(['swarm_volume_waiting']);
      expect(pinnedTo()).toEqual([1]);
      expect(world.log).toEqual([]);

      const [stack] = (await get()).stacks;

      await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect((await get()).stacks).toMatchObject([
        { state: 'blocked', error: expect.stringContaining('its data is there') },
      ]);

      world.resolved = [];
      (hosts[1] as Host).up = true;
      await pass();
      await pass();
      expect(world.resolved).toContain('swarm_volume_waiting');
      expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('needs a confirmation that names the services', async () => {
      await running();
      const node = await nodeId(1);
      const refused = {
        response: {
          code: 'CONTAINER_SWARM_LOCAL_DATA',
          volumes: [expect.objectContaining({ key: 'data', services: ['shop_db'] })],
        },
      };

      await expect(
        tenant(() => t.swarmNodes.updateNode(id, node, { availability: 'drain' }, actor)),
      ).rejects.toMatchObject(refused);
      await expect(tenant(() => t.swarmNodes.removeNode(id, node, {}, actor))).rejects.toMatchObject(refused);
      await expect(tenant(() => t.swarmNodes.removeNode(id, node, { force: true }, actor))).rejects.toMatchObject(
        refused,
      );
      await expect(tenant(() => t.lifecycle.dissolve(id, {}, actor))).rejects.toMatchObject(refused);
      expect(world.log).toEqual([]);

      await confirmed((confirm) => t.swarmNodes.updateNode(id, node, { availability: 'drain', confirm }, actor));
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'waiting', reason: 'server_drained' }]);
      expect(world.notices).toEqual([]);

      // Other servers do not matter.
      await tenant(async () => t.swarmNodes.removeNode(id, await nodeId(2), {}, actor));
    });

    it('needs a confirmation when a new role breaks a placement rule', async () => {
      await save(
        'services: { db: { image: x, volumes: ["data:/d"], deploy: { placement: { constraints: ["node.role==worker"] } } } }\nvolumes: { data: {} }',
      );
      await settle();
      await expect(
        tenant(async () => t.swarmNodes.updateNode(id, await nodeId(1), { role: 'manager' }, actor)),
      ).rejects.toMatchObject(code('LOCAL_DATA'));
      await tenant(async () => t.swarmNodes.updateNode(id, await nodeId(2), { role: 'manager' }, actor));
    });

    it('is not pinned again when it was replaced by an empty one', async () => {
      await running();
      await confirmed(async (confirm) => t.swarmNodes.removeNode(id, await nodeId(1), { force: true, confirm }, actor));
      await settle();
      hosts[1]?.volumes.clear();
      await tenant(() => t.swarmNodes.addNodes(id, [world.assign(hosts[1] as Host, 'worker')], actor));
      await settle();
      await pass();

      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'missing', reason: 'folder_missing' }]);
      expect(world.notices.filter((notice) => notice === 'swarm_volume_missing')).toHaveLength(1);
    });
  });
});
