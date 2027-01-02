import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { SWARM_VOLUME_STATES } from '../../constants/container-swarm-volumes.constants';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';
import type { SwarmVolumeDecision } from '../../types/swarm-volumes.types';

describe('ContainerSwarmStoragePlanService: kept data', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';
  const PG = DB.replace('data:/d', 'pg:/d').replace('{ data: {} }', '{ pg: {} }');
  const IMAGE = (service: string) => `services: { ${service}: { image: with-volume } }`;
  const QUESTION = 'CONTAINER_SWARM_VOLUME_QUESTION';
  const NOT_READY = 'CONTAINER_SWARM_VOLUME_NOT_READY';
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
  const removeStack = async () => {
    await tenant(() => t.stackActions.removeStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
  };
  const decide = async (volume: ContainerSwarmVolumeEntity, dto: object) => {
    const question = (await tenant(() => t.volumeActions.listVolumes(id, actor))).find(
      (v) => v.id === volume.id,
    )?.question;

    await tenant(() => t.volumeActions.decideVolume(id, volume.id, { question, ...dto } as never, actor));
  };
  const move = async (dto: object, volume = row()) =>
    await tenant(() => t.volumeActions.moveVolume(id, volume.id, dto as never, actor));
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

  describe('under a new name', () => {
    const DECISIONS: Array<SwarmVolumeDecision | null> = [
      null,
      { action: 'start_empty', itemIds: [] },
      { action: 'take_over', itemId: 'x', source: 'docker:x' },
      { action: 'accept', itemIds: [] },
      { action: 'delete' },
      { action: 'move', itemId: 'x', data: 'empty', serverOff: false },
    ];

    it('is asked about in every state and with every open decision', async () => {
      await running();
      const kept = { ...row() };

      for (const state of SWARM_VOLUME_STATES) {
        for (const decision of DECISIONS) {
          Object.assign(row(), kept, { state, decision });
          const { code, volumes } = await refusal(update(PG));

          expect([state, decision?.action, code]).toEqual([state, decision?.action, QUESTION]);
          expect(volumes[0].kept).toMatchObject([{ volumeId: kept.id, usable: decision === null }]);
        }
      }

      nothingStarted();
    });

    it('is asked about after a move, an accepted or a failed start that has not happened yet', async () => {
      await running();
      await move({ itemId: at(2), data: 'empty' });
      expect((await refusal(update(PG))).code).toBe(QUESTION);
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', itemId: at(2) });

      Object.assign(directory(2), { count: 0 });
      row().candidates = [];
      Object.assign([...world.copyRows.values()].find(({ itemId }) => itemId === at(2)) as object, { count: 9 });
      await pass();
      expect(row().state).toBe('outdated');
      (hosts[2] as Host).up = false;
      await decide(row(), { action: 'accept' });
      expect((await refusal(update(PG))).code).toBe(QUESTION);
    });

    it('is asked about while earlier data is only found or still copied', async () => {
      (hosts[1] as Host).earlier = ['docker:shop_data 5000 0'];
      await save(DB);
      await settle();
      expect(row()).toMatchObject({ state: 'question', reason: 'found_data' });
      (hosts[1] as Host).earlier = [];
      expect((await refusal(update(PG))).code).toBe(QUESTION);

      await decide(row(), { action: 'take_over', itemId: at(1), source: 'docker:shop_data' });
      await settle();
      expect(row().state).toBe('copying');
      expect((await refusal(update(PG))).code).toBe(QUESTION);
      nothingStarted();

      // Nor does it go with the stack.
      row().decision = null;
      Object.assign(row(), { state: 'question', reason: 'found_data' });
      await removeStack();
      expect((await refusal(save(DB, undefined, 'other'))).code).toBe(QUESTION);
    });

    it('a question that is open stays open when the kept volume moves', async () => {
      await running(IMAGE('db'), 'db:/d');
      const kept = row('db:/d');

      await update(IMAGE('database'));
      await settle();
      expect(row('database:/d')).toMatchObject({ state: 'question', reason: 'kept_data' });
      (hosts[2] as Host).up = false;
      await move({ itemId: at(2), data: 'empty' }, kept);
      await settle(60_000);
      await pass();
      expect(row('database:/d')).toMatchObject({ state: 'question', reason: 'kept_data' });
      expect(row('database:/d').candidates).toMatchObject([{ source: `volume:${kept.id}`, usable: false }]);
      expect(
        await refusal(decide(row('database:/d'), { action: 'take_over', ...row('database:/d').candidates[0] })),
      ).toMatchObject({ code: NOT_READY });
      (hosts[2] as Host).up = true;
      await settle(60_000);
      await pass();
      nothingStarted();
      expect(row('database:/d').candidates).toMatchObject([{ source: `volume:${kept.id}`, itemId: at(2) }]);
      expect(row('database:/d').candidates[0]).not.toHaveProperty('usable');
    });

    it('is asked about when a volume appears without the look before a save', async () => {
      await running();
      const kept = row().id;

      // A stack from before, or one whose volumes were not saved with it.
      Object.assign([...world.stackRows.values()][0] as object, { composeYaml: PG, state: 'pending' });
      await pass();
      expect(row('pg')).toMatchObject({
        state: 'question',
        reason: 'kept_data',
        candidates: [{ source: `volume:${kept}` }],
      });
      nothingStarted();
    });

    it('is asked about when another stack still uses the volume', async () => {
      const shared = (name: string) =>
        `services: { db: { image: a, volumes: ["v:/d"] } }\nvolumes: { v: { name: ${name} } }`;

      await save(shared('one'));
      await settle();
      await save(shared('one'), undefined, 'second');
      await settle();
      const { code, volumes } = await refusal(update(shared('two')));

      expect(code).toBe(QUESTION);
      expect(volumes[0].kept).toMatchObject([{ key: 'one', usable: false }]);
    });
  });

  it('another server for the volume does not end the search that is still open', async () => {
    (hosts[1] as Host).earlier = ['docker:shop_data 5000 0'];
    await save(DB);
    await settle();
    await update(DB, [{ key: 'data', itemId: at(2) }]);
    expect(row()).toMatchObject({ state: 'planned', reason: 'searching', itemId: at(2) });
    expect(await refusal(decide(row(), { action: 'start_empty' }))).toMatchObject({ code: NOT_READY });
    await settle(60_000);
    expect(row()).toMatchObject({ state: 'question', reason: 'found_data' });
  });

  it('data that is still copied does not become another kind of volume', async () => {
    (hosts[1] as Host).earlier = ['docker:shop_data 5000 0'];
    await save(DB);
    await settle();
    await decide(row(), { action: 'take_over', itemId: at(1), source: 'docker:shop_data' });
    expect(row().placedAt).toBeNull();
    expect(
      await refusal(update(DB.replace('data: {}', 'data: { driver_opts: { type: none, o: bind, device: /srv/x } }'))),
    ).toMatchObject({ code: 'CONTAINER_SWARM_VOLUME_PINNED' });
    expect(row().kind).toBe('volume');
  });

  describe('two requests at once', () => {
    it('only one of two stacks gets the kept volume, the other one is not saved', async () => {
      await running();
      const kept = row().id;

      await removeStack();
      const results = await Promise.all(
        ['one', 'two'].map(async (name) => (await refusal(save(DB, [{ key: 'data', volumeId: kept }], name))).code),
      );

      expect(results.sort()).toEqual(['CONTAINER_SWARM_VOLUME_CHANGED', 'accepted']);
      expect([world.stackRows.size, world.volumeRows.size]).toEqual([1, 1]);
    });
  });
});

describe('ContainerSwarmStoragePlanService: local data of a swarm', () => {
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
  const remove = async () => {
    const [stack] = (await get()).stacks;

    await tenant(() => t.stackActions.removeStack(id, stack?.id as string, actor));
  };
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

  it('asks before a global service keeps separate data on every server', async () => {
    const file =
      'services: { db: { image: x, volumes: ["data:/d"], deploy: { mode: global } } }\nvolumes: { data: {} }';

    await expect(save(file)).rejects.toMatchObject({
      response: {
        code: 'CONTAINER_SWARM_VOLUME_QUESTION',
        volumes: [expect.objectContaining({ question: 'per_server' })],
      },
    });
    await save(file, [{ key: 'data', perServer: true }]);
    await settle();
    expect(pinnedTo()).toEqual([0, 1, 2]);
    expect(world.log).toEqual(expect.arrayContaining(['create 0', 'create 1', 'create 2']));
    expect(world.deployed[0]).not.toContain('max_replicas_per_node');
  });

  describe('new names', () => {
    it('of a volume: the data is offered and continues', async () => {
      await running();
      const renamed = DB.replaceAll('data:', 'files:').replace('data: {}', 'files: {}');
      const before = row().id;

      await expect(update(renamed)).rejects.toMatchObject({
        response: {
          code: 'CONTAINER_SWARM_VOLUME_QUESTION',
          volumes: [expect.objectContaining({ key: 'files', question: 'renamed', kept: [expect.anything()] })],
        },
      });
      await update(renamed, [{ key: 'files', volumeId: before }]);
      await settle();
      expect(await volumes()).toMatchObject([{ id: before, key: 'files', state: 'ready' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('of a service: same volume', async () => {
      await running();
      await update(DB.replace('db:', 'database:'));
      await settle();
      expect(await volumes()).toMatchObject([{ key: 'data', services: ['shop_database'], state: 'ready' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('of a stack: the data of the removed one is offered', async () => {
      await running();
      await remove();
      await settle();
      expect(await volumes()).toMatchObject([{ services: [], state: 'ready' }]);
      await expect(save(DB, undefined, 'store')).rejects.toMatchObject(code('VOLUME_QUESTION'));
      await save(DB, [{ key: 'data', volumeId: row().id }], 'store');
      await settle();
      expect(await volumes()).toMatchObject([{ stack: 'store', key: 'data', itemId: hosts[1]?.id }]);
    });

    it('starts empty beside the kept data when chosen', async () => {
      await running();
      await update(DB.replaceAll('data:', 'files:').replace('data: {}', 'files: {}'), [
        { key: 'files', startEmpty: true },
      ]);
      await settle();
      expect((await volumes()).map(({ key, services }) => [key, services.length])).toEqual([
        ['data', 0],
        ['files', 1],
      ]);
    });
  });

  describe('volumes of an image under a new name', () => {
    const file = 'services: { db: { image: postgres } }';
    let before: string;

    beforeEach(async () => {
      world.images = { postgres: ['/var/lib/postgresql/data'] };
      await save(file);
      await settle();
      Object.assign(directory(1), { data: 'filled', used: true, count: 4 });
      await pass();
      before = row().id;
      world.log = [];
    });

    const kept = () => ({ action: 'take_over', itemId: hosts[1]?.id, source: `volume:${before}` });
    const asks = async () => {
      expect(world.log).not.toContain('deploy');
      expect(world.log.filter((entry) => entry.startsWith('create'))).toEqual([]);
      expect((await volumes()).filter(({ state }) => state === 'question')).toMatchObject([
        {
          reason: 'kept_data',
          candidates: [{ source: `volume:${before}`, name: 'shop / db:/var/lib/postgresql/data' }],
        },
      ]);

      return (await volumes()).findIndex(({ state }) => state === 'question');
    };

    it('ask when the service was renamed, and continue with the kept data', async () => {
      await update('services: { database: { image: postgres } }');
      await settle();
      await decide(kept(), await asks());
      expect(world.log).toEqual(['deploy']);
      expect(await volumes()).toMatchObject([
        { id: before, key: 'database:/var/lib/postgresql/data', services: ['shop_database'], state: 'ready' },
      ]);
    });

    it.each([
      ['stack', file],
      ['stack and the service', 'services: { database: { image: postgres } }'],
    ])('ask when the %s was renamed', async (_name, next) => {
      await remove();
      await settle();
      world.log = [];
      await save(next, undefined, 'shop2');
      await settle();
      await decide(kept(), await asks());
      expect(world.log).toEqual(['deploy']);
      expect(await volumes()).toMatchObject([{ id: before, stack: 'shop2', itemId: hosts[1]?.id }]);
    });

    it('start empty only when that was chosen', async () => {
      await update('services: { database: { image: postgres } }');
      await settle();
      await decide({ action: 'start_empty' }, await asks());
      expect(world.log).toEqual(expect.arrayContaining(['create 2', 'deploy']));
      expect((await volumes()).find(({ id: volumeId }) => volumeId === before)?.services).toEqual([]);
    });
  });

  it('changes volumes and stack together or not at all', async () => {
    await running();
    const kept = row().id;
    const stacks = t.rows.stacks as { requeue: unknown };
    const { requeue } = stacks;

    stacks.requeue = async () => {
      throw new Error('process died');
    };

    await expect(
      update(DB.replace('data:/var', 'pg:/var').replace('{ data: {} }', '{ pg: {} }'), [{ key: 'pg', volumeId: kept }]),
    ).rejects.toThrow('process died');
    stacks.requeue = requeue;

    const [stack] = (await get()).stacks;

    await tenant(() => t.stackActions.redeployStack(id, stack?.id as string, actor));
    await settle();
    expect(await volumes()).toMatchObject([{ id: kept, key: 'data', state: 'ready' }]);
    expect(world.log).toEqual(['deploy']);
  });

  it('refuses more volumes than a swarm can have', async () => {
    const names = Array.from({ length: 201 }, (_, index) => `v${index}`);

    await expect(
      save(
        `services: { x: { image: a, volumes: [${names.map((name) => `"${name}:/${name}"`).join()}] } }\nvolumes: { ${names.map((name) => `${name}: {}`).join()} }`,
      ),
    ).rejects.toMatchObject(code('LIMIT_REACHED'));
  });
});
