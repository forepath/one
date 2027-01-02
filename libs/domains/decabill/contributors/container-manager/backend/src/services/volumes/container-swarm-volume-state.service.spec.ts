import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmVolumeStateService', () => {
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
  const decide = async (dto: object, index = 0) => {
    const volume = (await volumes())[index];

    await tenant(() =>
      t.volumeActions.decideVolume(id, volume?.id as string, { question: volume?.question, ...dto } as never, actor),
    );
    await settle();
  };
  const code = (value: string) => ({ response: { code: `CONTAINER_SWARM_${value}` } });
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const pinnedTo = () =>
    world.cluster.filter((node) => node.labels.has(row().id)).map((node) => hosts.indexOf(node.host));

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

  describe('data that is wrong', () => {
    it('missing: one state and one notice, empty only when confirmed', async () => {
      await running();
      directory(1).data = 'empty';
      await pass();
      await pass();

      expect(await volumes()).toMatchObject([{ state: 'missing', reason: 'folder_empty' }]);
      expect(world.notices).toEqual(['swarm_volume_missing']);
      expect(world.log).toEqual([]);
      await expect(decide({ action: 'accept' })).rejects.toMatchObject(code('VOLUME_NOT_READY'));

      await decide({ action: 'start_empty' });
      await pass();
      expect(world.log).toEqual(['create 1']);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('missing, then restored: goes on alone', async () => {
      await running();
      directory(1).data = 'none';
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'missing' }]);
      Object.assign(directory(1), { data: 'filled', count: 1_800_000_000 });
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('hidden by another Docker volume of the same name: without its pin until that is gone', async () => {
      await running();
      directory(1).taken = true;
      await pass();
      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'name_taken' }]);

      directory(1).taken = false;
      await pass();
      expect(pinnedTo()).toEqual([1]);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('outdated: locked and without its pin until confirmed', async () => {
      await running();
      directory(1).count = 2;
      await pass();

      expect(world.log).toEqual(['hold 1', 'pin rm 1']);
      expect(world.notices).toEqual(['swarm_volume_outdated']);
      expect(await volumes()).toMatchObject([{ state: 'outdated', reason: 'older_data' }]);

      await decide({ action: 'accept' });
      // The pin comes back at once, not with the next regular look.
      expect(directory(1)).toMatchObject({ held: false, count: 5 });
      expect(pinnedTo()).toEqual([1]);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });
  });
});
