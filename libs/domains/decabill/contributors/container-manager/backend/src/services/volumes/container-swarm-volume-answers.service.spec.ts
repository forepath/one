import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmVolumeAnswersService: kept data', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';
  const PG = DB.replace('data:/d', 'pg:/d').replace('{ data: {} }', '{ pg: {} }');
  const IMAGE = (service: string) => `services: { ${service}: { image: with-volume } }`;
  const QUESTION = 'CONTAINER_SWARM_VOLUME_QUESTION';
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
  const rows = () => [...world.volumeRows.values()];
  const row = (key = 'data') => rows().find((entry) => entry.key === key) as ContainerSwarmVolumeEntity;
  const at = (host: number) => (hosts[host] as Host).id;
  const directory = (host: number, key = 'data') => hosts[host]?.volumes.get(row(key).id) as HostVolume;
  const save = async (composeYaml: string, volumes?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: volumes as never }, actor));
  const update = async (composeYaml: string, volumes?: object[]) =>
    await tenant(() =>
      t.stackActions.updateStack(
        id,
        [...world.stackRows.keys()][0] as string,
        { composeYaml, volumes } as never,
        actor,
      ),
    );
  const decide = async (volume: ContainerSwarmVolumeEntity, dto: object) => {
    const question = (await tenant(() => t.volumeActions.listVolumes(id, actor))).find(
      (v) => v.id === volume.id,
    )?.question;

    await tenant(() => t.volumeActions.decideVolume(id, volume.id, { question, ...dto } as never, actor));
  };
  const refusal = async (work: Promise<unknown>) =>
    await work.then(
      () => ({ code: 'accepted' }),
      ({ response }) => response,
    );
  /** The new volume neither exists on a server nor was its stack deployed. */
  const nothingStarted = () => {
    expect(world.log).not.toContain('deploy');
    expect(rows().filter(({ key, placedAt }) => !['data', '/srv/db', 'db:/d'].includes(key) && placedAt)).toEqual([]);
  };

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    world.images = { 'with-volume': ['/d'] };
    t = setup(world);
    hosts = ['a', 'b', 'c'].map((name) => world.host(name));
    ({ id } = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: hosts.map((host, index) => world.assign(host, index === 0 ? 'manager' : 'worker')),
        },
        actor,
      ),
    ));
    await settle();
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  /** The service runs on the second server and has data. */
  async function running(file = DB, key = 'data') {
    await save(file);
    await settle();
    Object.assign(directory(1, key), { data: 'filled', used: true, count: 4 });
    await pass();
    world.log = [];
  }

  describe('that a volume cannot go on with', () => {
    const GLOBAL = (name: string) =>
      `services: { db: { image: a, volumes: ["${name}:/d"], deploy: { mode: global } } }\nvolumes: { ${name}: {} }`;
    const cases: Array<[string, string, object[] | undefined, string, object]> = [
      ['one server to all', DB, undefined, GLOBAL('pg'), { perServer: true }],
      ['all servers to one', GLOBAL('data'), [{ key: 'data', perServer: true }], PG, {}],
      ['a folder to a volume', 'services: { db: { image: a, volumes: ["/srv/db:/d"] } }', undefined, PG, {}],
    ];

    it.each(cases)(
      '%s: is shown, and has to be left behind explicitly',
      async (_name, before, choices, after, extra) => {
        await save(before, choices);
        await settle();
        const kept = rows()[0] as ContainerSwarmVolumeEntity;
        const choice = { key: 'pg', ...extra };

        expect(kept.placedAt).toBeTruthy();
        world.log = [];
        const { code, volumes } = await refusal(update(after, [choice]));

        expect(code).toBe(QUESTION);
        expect(volumes[0]).toMatchObject({ question: 'renamed', kept: [{ volumeId: kept.id, usable: false }] });
        await expect(update(after, [{ ...choice, volumeId: kept.id }])).rejects.toMatchObject({ status: 400 });
        nothingStarted();
        await update(after, [{ ...choice, startEmpty: true }]);
        await settle();
        expect(world.log).toContain('deploy');
        expect(world.volumeRows.get(kept.id)).toMatchObject({ users: [] });
      },
    );

    it('does not suggest a new name as the way to keep it', async () => {
      await running();
      const { message } = await refusal(update(GLOBAL('data')));

      expect(message).toContain('starts without this data');
      expect(message).toContain('backup');
    });
  });

  describe('starting empty', () => {
    it.each([
      [
        'separate data per server',
        async () => await save(IMAGE('db').replace('with-volume', 'with-volume, deploy: { mode: global }')),
      ],
      [
        'kept data',
        async () => {
          await running(IMAGE('old'), 'old:/d');
          await update(IMAGE('db'));
        },
      ],
    ])('as the answer about %s does not skip the search for earlier data', async (_name, prepare) => {
      await prepare();
      await settle();
      world.log = [];
      (hosts[1] as Host).earlier = ['docker:abc 5000 1'];
      expect(row('db:/d').state).toBe('question');
      await decide(row('db:/d'), { action: 'start_empty' });
      await settle(60_000);
      expect(row('db:/d')).toMatchObject({ state: 'question', reason: 'found_data', placedAt: null });
      expect(world.log).not.toContain('deploy');
      // This time the search was shown.
      await decide(row('db:/d'), { action: 'start_empty' });
      await settle(60_000);
      expect(row('db:/d')).toMatchObject({ state: 'ready' });
      expect(world.log).toContain('deploy');
    });
  });

  it('a confirmation only counts for the change it was shown for', async () => {
    await running();
    const node = [...world.nodeRows.values()].find(({ itemId }) => itemId === at(1))?.id as string;
    const drain = await refusal(tenant(() => t.swarmNodes.updateNode(id, node, { availability: 'drain' }, actor)));

    expect(drain.code).toBe('CONTAINER_SWARM_LOCAL_DATA');

    for (const work of [
      () => t.lifecycle.dissolve(id, { force: true, confirm: drain.confirm }, actor),
      () => t.swarmNodes.removeNode(id, node, { force: true, confirm: drain.confirm }, actor),
    ]) {
      expect((await refusal(tenant(work as () => Promise<unknown>))).code).toBe('CONTAINER_SWARM_LOCAL_DATA');
    }

    const gentle = await refusal(tenant(() => t.lifecycle.dissolve(id, {}, actor)));

    expect(
      (await refusal(tenant(() => t.lifecycle.dissolve(id, { force: true, confirm: gentle.confirm }, actor)))).code,
    ).toBe('CONTAINER_SWARM_LOCAL_DATA');
  });
});

describe('ContainerSwarmVolumeAnswersService: local data of a swarm', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';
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

  describe('an answer', () => {
    it('only counts for the servers that were shown', async () => {
      await save('services: { g: { image: a, volumes: ["d:/d"], deploy: { mode: global } } }\nvolumes: { d: {} }', [
        { key: 'd', perServer: true },
      ]);
      await settle();

      for (const host of hosts) {
        for (const volume of host.volumes.values()) Object.assign(volume, { data: 'filled', used: true, count: 4 });
      }

      await pass();
      const added = world.host('d', { earlier: ['docker:shop_d 5000 0'] });

      hosts.push(added);
      await tenant(() => t.swarmNodes.addNodes(id, [world.assign(added, 'worker')], actor));
      await settle(60_000);
      directory(1).data = 'none';
      await pass();
      expect((await volumes())[0]?.question).toEqual({
        state: 'question',
        reason: 'found_data',
        itemIds: [added.id],
        unchecked: [],
      });
      world.log = [];
      await decide({ action: 'start_empty' });
      await pass();
      expect(world.log).toContain('create 3');
      expect(world.log).not.toContain('create 1');
      expect(await volumes()).toMatchObject([
        { state: 'missing', question: { state: 'missing', itemIds: [hosts[1]?.id] } },
      ]);
    });

    it('to an earlier state is refused with the new one', async () => {
      await running();
      directory(1).data = 'none';
      await pass();
      const question = (await volumes())[0]?.question;

      Object.assign(directory(1), { data: 'filled', count: 2 });
      await pass();
      await expect(decide({ action: 'start_empty', question })).rejects.toMatchObject({
        response: { code: 'CONTAINER_SWARM_VOLUME_CHANGED', volumes: [{ state: 'outdated' }] },
      });
    });

    it('to a change of a server covers exactly the listed volumes', async () => {
      await running();
      const node = await nodeId(1);
      const drain = (confirm?: string) =>
        tenant(() => t.swarmNodes.updateNode(id, node, { availability: 'drain', confirm }, actor));
      const { confirm } = await drain().catch((error) => error.response);

      await save(
        'services: { web: { image: a, volumes: ["files:/f"] } }\nvolumes: { files: {} }',
        [{ key: 'files', itemId: hosts[1]?.id }],
        'web',
      );
      await settle();
      const again = await drain(confirm).catch((error) => error.response);

      expect(again).toMatchObject({
        code: 'CONTAINER_SWARM_LOCAL_DATA',
        volumes: [{ key: 'data' }, { key: 'files' }],
      });
      await expect(drain('true')).rejects.toMatchObject(code('LOCAL_DATA'));
      await drain(again.confirm);
    });
  });
});
