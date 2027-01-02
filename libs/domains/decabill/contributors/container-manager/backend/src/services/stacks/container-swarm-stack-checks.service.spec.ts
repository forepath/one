import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmStackChecksService', () => {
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

  it('does not write volumes from a file that was replaced meanwhile', async () => {
    await running();
    const [stack] = (await get()).stacks;
    const files = t.files as unknown as { run: (...args: unknown[]) => Promise<unknown> };
    const { run } = files;

    await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));

    files.run = async (...args) => {
      if (args[1] === 'storage') {
        files.run = run;
        await update('services: { web: { image: nginx } }');
      }

      return await run.apply(files, args);
    };

    await pass();
    expect(await volumes()).toMatchObject([{ key: 'data', services: [] }]);
  });

  describe('images with unusual volumes', () => {
    it.each([
      ['too many', Array.from({ length: 3000 }, (_, index) => `/v${index}`), 'declares 3000 volumes'],
      ['a very long path', [`/${'x'.repeat(400)}`], 'too long'],
    ])('are refused: %s', async (_name, paths, text) => {
      world.images = { postgres: paths };
      await save('services: { db: { image: postgres } }');
      await settle();
      expect(world.volumeRows.size).toBe(0);
      expect((await get()).stacks).toMatchObject([{ state: 'failed', error: expect.stringContaining(text) }]);
    });

    it('a new one offers what the running container has at its path', async () => {
      await running();
      const source = `docker:${'ab'.repeat(32)}`;

      world.images = { postgres: ['/var/lib/extra'] };
      (hosts[1] as Host).earlier = [`${source} 5000 1`];
      const [stack] = (await get()).stacks;

      await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect((await volumes())[1]).toMatchObject({
        state: 'question',
        reason: 'new_image_volume',
        candidates: [{ itemId: hosts[1]?.id, source }],
      });
      (hosts[1] as Host).copy = 'done';
      await decide({ action: 'take_over', itemId: hosts[1]?.id, source }, 1);
      expect(world.log.at(-1)).toBe('deploy');
    });
  });
});
