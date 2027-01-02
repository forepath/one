import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';
const EARLIER = 'docker:shop_data 5000 0';

describe('ContainerSwarmStackRowsService', () => {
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
  const update = async (composeYaml: string, choices?: object[]) => {
    const [stack] = (await get()).stacks;

    return await tenant(() =>
      t.stackActions.updateStack(id, stack?.id as string, { composeYaml, volumes: choices as never }, actor),
    );
  };
  const decide = async (dto: object, index = 0) => {
    const volume = (await volumes())[index];

    await tenant(() =>
      t.volumeActions.decideVolume(id, volume?.id as string, { question: volume?.question, ...dto } as never, actor),
    );
    await settle();
  };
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

  describe('volumes of images', () => {
    const file = 'services: { db: { image: postgres } }';

    it('get a name on the pinned server before the first start', async () => {
      world.images['postgres'] = ['/var/lib/postgresql/data'];
      await save(file);
      await settle();

      expect(await volumes()).toMatchObject([{ key: 'db:/var/lib/postgresql/data', fromImage: true, state: 'ready' }]);
      expect(world.deployed[0]).toContain('target: /var/lib/postgresql/data');
      expect(pinnedTo()).toEqual([1]);
    });

    it('stop a stack with several replicas and an image that cannot be read', async () => {
      world.images['postgres'] = ['/data'];
      await save('services: { db: { image: postgres, deploy: { replicas: 2 } } }');
      await settle();
      expect((await get()).stacks).toMatchObject([{ state: 'failed', error: expect.stringContaining('/data') }]);

      world.images['postgres'] = null;
      await update(file);
      await settle();
      expect((await get()).stacks).toMatchObject([
        { state: 'failed', error: expect.stringContaining('cannot be read') },
      ]);
      expect(world.deployed).toEqual([]);
    });

    it('wait for a decision when a new version moves its data', async () => {
      await running();
      world.images['postgres'] = ['/var/lib/postgresql'];

      const [stack] = (await get()).stacks;

      await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect(world.log).not.toContain('deploy');
      expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
      expect((await volumes())[1]).toMatchObject({ state: 'question', reason: 'new_image_volume' });

      await decide({ action: 'start_empty' }, 1);
      expect(world.log).toContain('deploy');
      expect((await volumes())[1]).toMatchObject({ state: 'ready', itemId: hosts[1]?.id });
    });
  });

  describe('data of an earlier deployment', () => {
    it('is offered, copied on its server and only then used', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();

      expect(world.log).toEqual([]);
      expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
      expect(await volumes()).toMatchObject([
        {
          state: 'question',
          reason: 'found_data',
          candidates: [{ itemId: hosts[2]?.id, source: 'docker:shop_data', bytes: 5000 }],
        },
      ]);
      await expect(
        decide({ action: 'take_over', itemId: hosts[1]?.id, source: 'docker:shop_data' }),
      ).rejects.toMatchObject({ status: 400 });

      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      expect(world.log).toEqual(['copy 2']);
      expect(await volumes()).toMatchObject([{ state: 'copying' }]);

      (hosts[2] as Host).copy = 'done';
      await settle();
      expect(world.log).toEqual(['copy 2', 'create 2', 'pin add 2', 'deploy']);
      expect(directory(2).data).toBe('filled');
    });

    it('is not used when the copy fails: the question comes back', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      (hosts[2] as Host).copy = 'failed';
      await settle();

      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'copy_failed', candidates: [{}] }]);
      expect(world.deployed).toEqual([]);
      await decide({ action: 'start_empty' });
      expect(world.deployed).toHaveLength(1);
    });

    it('that is still in use: says what has to be stopped first', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();
      const run = world.run.bind(world);

      jest
        .spyOn(world, 'run')
        .mockImplementation((host, script, input) =>
          script.includes('copy.source') && script.includes('DECABILL_EOF')
            ? { code: 64, stdout: '', stderr: '' }
            : run(host, script, input),
        );
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'copy_in_use' }]);
      expect((await get()).stacks).toMatchObject([
        { state: 'blocked', error: expect.stringContaining('stop the old service first (scale it to 0)') },
      ]);
    });

    it('is not ruled out while a server does not answer', async () => {
      (hosts[2] as Host).up = false;
      await save(DB);
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'question', reason: 'server_unchecked' }]);
      expect(world.deployed).toEqual([]);

      (hosts[2] as Host).up = true;
      await pass();
      expect(world.deployed).toHaveLength(1);
    });

    it('at a path of the customer decides about the server', async () => {
      (hosts[2] as Host).earlier = ['path 100 0'];
      await save('services: { db: { image: x, volumes: ["/srv/db:/d"] } }');
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'question', reason: 'found_data', kind: 'bind' }]);
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'path' });
      expect(world.log).toEqual(['create 2', 'pin add 2', 'deploy']);
      expect(world.deployed[0]).toContain(`/var/lib/decabill/volumes/${row().id}/mount`);
    });
  });
});
