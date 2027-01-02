import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { DockerNode, Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmVolumeQueriesService', () => {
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
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
  const update = async (composeYaml: string, choices?: object[]) => {
    const [stack] = (await get()).stacks;

    return await tenant(() =>
      t.stackActions.updateStack(id, stack?.id as string, { composeYaml, volumes: choices as never }, actor),
    );
  };
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const nodeOf = (host: number) => world.cluster.find((node) => node.host === hosts[host]) as DockerNode;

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

  it('a deployed stack is shown as blocked while one of its volumes is not there', async () => {
    await running();

    const shown = async () => {
      const [stack] = (await get()).stacks;
      const detail = await tenant(() => t.stackActions.getStack(id, stack?.id as string, actor));

      expect([detail.state, detail.error]).toEqual([stack?.state, stack?.error]);

      return [stack?.state, stack?.error];
    };

    expect(await shown()).toEqual(['deployed', null]);
    (hosts[1] as Host).up = false;
    await pass();
    expect(await shown()).toEqual(['blocked', expect.stringContaining('waits for the server')]);
    (hosts[1] as Host).up = true;
    Object.assign(directory(1), { data: 'none' });
    await pass();
    expect(await shown()).toEqual(['blocked', expect.stringContaining('is missing on the server')]);
    Object.assign(directory(1), { data: 'filled', count: 1_800_000_000 });
    await pass();
    expect(await shown()).toEqual(['deployed', null]);
  });

  it('shows services that Swarm no longer starts', async () => {
    await running();
    world.stopped = ['shop_db', 'other_db'];
    await pass();
    expect((await get()).stacks).toMatchObject([{ stoppedServices: ['shop_db'] }]);
    const [stack] = (await get()).stacks;

    world.stopped = [];
    await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));
    await settle();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed', stoppedServices: [] }]);
  });

  it('forgets volumes that never had a directory, and says nothing to strangers', async () => {
    (hosts[1] as Host).createError = 62;
    await save(DB);
    await settle();
    const stranger = { userId: 'user-2', actorUserId: 'user-2' };

    await expect(tenant(() => t.volumeActions.listVolumes(id, stranger))).rejects.toMatchObject({ status: 404 });
    await expect(
      tenant(() => t.volumeActions.decideVolume(id, row().id, { action: 'start_empty' } as never, stranger)),
    ).rejects.toMatchObject({ status: 404 });
    await update('services: { web: { image: nginx } }');
    expect(world.volumeRows.size).toBe(0);
    expect(nodeOf(1).labels.size).toBe(0);
  });
});
