import { runWithTenantId } from '@forepath/shared/backend';

import { SWARM_VOLUME_STATES } from '../constants/container-swarm-volumes.constants';
import type { SwarmVolumeDecision, ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import { actor, type Host, type HostVolume, NETWORK, setup, World } from '../utils/__fixtures__/swarm-world';

const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';
const PG = DB.replace('data:/d', 'pg:/d').replace('{ data: {} }', '{ pg: {} }');
const IMAGE = (service: string) => `services: { ${service}: { image: with-volume } }`;
const QUESTION = 'CONTAINER_SWARM_VOLUME_QUESTION';
const NOT_READY = 'CONTAINER_SWARM_VOLUME_NOT_READY';

/** A stateful service never starts empty next to data without that question, whatever happens to the data. */
describe('kept data', () => {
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
    await tenant(() => t.workloads.createStack(id, { name, composeYaml, volumes: volumes as never }, actor));
  const update = async (composeYaml: string, volumes?: object[]) =>
    await tenant(() =>
      t.workloads.updateStack(id, [...world.stackRows.keys()][0] as string, { composeYaml, volumes } as never, actor),
    );
  const removeStack = async () => {
    await tenant(() => t.workloads.removeStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
  };
  const decide = async (volume: ContainerSwarmVolumeEntity, dto: object) => {
    const question = (await tenant(() => t.workloads.listVolumes(id, actor))).find((v) => v.id === volume.id)?.question;

    await tenant(() => t.workloads.decideVolume(id, volume.id, { question, ...dto } as never, actor));
  };
  const move = async (dto: object, volume = row()) =>
    await tenant(() => t.workloads.moveVolume(id, volume.id, dto as never, actor));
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
      t.service.create(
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
    t.reconciler.onModuleDestroy();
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

  describe('a server that could not be searched', () => {
    const EARLIER = 'docker:shop_data 5000 0';
    const shown = async () => (await tenant(() => t.workloads.listVolumes(id, actor)))[0];
    const stack = () => [...world.stackRows.values()][0];

    /** The second server has data; the third one too, but it is down. */
    beforeEach(async () => {
      Object.assign(hosts[1] as Host, { earlier: [EARLIER] });
      Object.assign(hosts[2] as Host, { up: false, earlier: ['docker:shop_data 900000 0'] });
      await save(DB);
      await settle();
      await pass();
      world.log = [];
    });

    it('is named with the question, and the answer covers exactly it', async () => {
      const volume = await shown();

      expect(volume).toMatchObject({
        state: 'question',
        reason: 'found_data',
        candidates: [{ itemId: at(1), source: 'docker:shop_data' }],
        unchecked: [{ itemId: at(2), serverName: 'host-10.200.0.3' }],
        question: { itemIds: [at(1)], unchecked: [at(2)] },
      });
      expect(volume?.candidates).toHaveLength(1);
      expect(stack()?.error).toContain('could not be searched: host-10.200.0.3');

      for (const unchecked of [undefined, [], [at(0)]]) {
        const answer = { action: 'start_empty', question: { ...volume?.question, unchecked } };

        expect(await refusal(decide(row(), answer))).toMatchObject({ code: 'CONTAINER_SWARM_VOLUME_CHANGED' });
      }

      // The entry for the server is not data.
      await expect(decide(row(), { action: 'take_over', itemId: at(2), source: 'unchecked' })).rejects.toMatchObject({
        status: 400,
      });
      expect(row().decision).toBeNull();
    });

    it('is searched as soon as it is back', async () => {
      (hosts[2] as Host).up = true;
      await pass();
      expect(await shown()).toMatchObject({ candidates: [{}, {}], unchecked: [], question: { unchecked: [] } });
      expect(world.log).not.toContain('deploy');
    });

    it('starting without it is possible, and final once the service has started', async () => {
      await decide(row(), { action: 'start_empty' });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', candidates: [] });
      expect(world.log).toContain('deploy');
    });

    it.each([
      ['start_empty', {}],
      ['take_over', { source: 'docker:shop_data' }],
    ])('%s: data on it is another question when it is back before the first start', async (action, extra) => {
      if (action === 'take_over') (hosts[1] as Host).copy = 'running';

      await decide(row(), { action, ...(action === 'take_over' ? { itemId: at(1), ...extra } : {}) });

      if (action === 'take_over') {
        await settle();
        expect(row().state).toBe('copying');
        (hosts[1] as Host).copy = 'done';
      }

      (hosts[2] as Host).up = true;
      await settle(60_000);
      await pass();
      expect(row()).toMatchObject({ state: 'question', reason: 'found_data', placedAt: null, decision: null });
      expect((await shown())?.candidates.map(({ itemId }) => itemId).sort()).toEqual([at(1), at(2)].sort());
      expect(world.log).not.toContain('deploy');
      // Now everything was shown.
      await decide(row(), { action: 'start_empty' });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', placedAt: expect.any(Date) });
      expect(directory(Number(row().itemId === at(1)))?.data ?? 'empty').toBe('empty');
      expect(world.log).toContain('deploy');
    });

    describe('an answer while a pass searches', () => {
      /** Answers right before the pass writes what it found. */
      const during = async (answer: () => Promise<unknown>) => {
        const service = t.reconciler['preparation']['volumes'];
        const ask = service.askCustomer.bind(service);
        let done = false;

        service.askCustomer = async (...args) => {
          if (!done) {
            done = true;
            await answer();
          }

          return await ask(...args);
        };

        // The server that is back joins first.
        for (let left = 3; left > 0 && !done; left--) await tenant(() => t.reconciler.reconcile(id));

        service.askCustomer = ask;
        expect(done).toBe(true);
      };

      it('does not cover a server that was not named in it', async () => {
        await update(DB, [{ key: 'data', itemId: at(0) }]);
        await settle(60_000);
        const before = await shown();

        // The named server is back; the other one is silent now.
        Object.assign(hosts[2] as Host, { up: true, earlier: [] });
        (hosts[1] as Host).up = false;
        await during(async () => await decide(row(), { action: 'start_empty', question: before?.question }));
        expect(row()).toMatchObject({ state: 'question', reason: 'server_unchecked', decision: null });
        expect((await shown())?.unchecked).toMatchObject([{ itemId: at(1) }]);
        await settle(60_000);
        expect(row()).toMatchObject({ decision: null, placedAt: null });
        expect(world.log).not.toContain('deploy');
      });

      it('counts when it knew everything', async () => {
        const before = await shown();

        Object.assign(hosts[2] as Host, { up: true, earlier: [] });
        await during(async () => await decide(row(), { action: 'start_empty', question: before?.question }));
        expect(row().decision).toMatchObject({ action: 'start_empty' });
        await settle(60_000);
        expect(row()).toMatchObject({ state: 'ready', placedAt: expect.any(Date) });
      });

      it('changes nothing for the other volumes when it is refused', async () => {
        await removeStack();
        world.volumeRows.clear();
        await save(
          'services: { db: { image: postgres, volumes: ["data:/d", "more:/m"] } }\nvolumes: { data: {}, more: {} }',
          [
            { key: 'data', itemId: at(0) },
            { key: 'more', itemId: at(0) },
          ],
        );
        await settle(60_000);
        const { itemId, source } = row().candidates.find((entry) => entry.source.startsWith('docker')) as never;
        const { volumes } = t.storage as never as { volumes: { patchUndecided: () => Promise<boolean> } };
        const write = volumes.patchUndecided;

        volumes.patchUndecided = async () => false;
        expect(await refusal(decide(row(), { action: 'take_over', itemId, source }))).toMatchObject({
          code: 'CONTAINER_SWARM_VOLUME_CHANGED',
        });
        expect(rows().map((entry) => entry.itemId)).toEqual([at(0), at(0)]);
        volumes.patchUndecided = write;
        await decide(row(), { action: 'take_over', itemId, source });
        expect(row('more').itemId).toBe(at(1));
      });

      it('is refused when another question was written since it was read', async () => {
        const question = (await shown())?.question;
        const storage = t.workloads['storage'];
        const list = storage.list.bind(storage);
        let calls = 0;

        storage.list = async (...args) => {
          const result = await list(...args);

          calls += 1;

          // The first one is what the customer sees, the second one what the answer is compared with.
          if (calls === 2) row().candidates = [];

          return result;
        };

        expect(await refusal(decide(row(), { action: 'start_empty', question }))).toMatchObject({
          code: 'CONTAINER_SWARM_VOLUME_CHANGED',
        });
        expect(row().decision).toBeNull();
      });
    });

    it('back without data does not ask again', async () => {
      await decide(row(), { action: 'start_empty' });
      Object.assign(hosts[2] as Host, { up: true, earlier: [] });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready' });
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

  describe('a decision whose server is gone', () => {
    it.each(['accept', 'start_empty'])('%s: ends with a move once the server is off', async (action) => {
      await running();

      if (action === 'accept') Object.assign(directory(1), { count: 2 });
      else Object.assign(directory(1), { data: 'none' });

      await pass();
      (hosts[1] as Host).up = false;
      await decide(row(), { action });
      await settle(60_000);
      expect(row().decision).toMatchObject({ action });
      expect(await refusal(move({ itemId: at(2), data: 'empty' }))).toMatchObject({ code: NOT_READY });
      await move({ itemId: at(2), data: 'empty', serverOff: true });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', itemId: at(2), decision: null });
    });

    it('taking data over: the same', async () => {
      (hosts[1] as Host).earlier = ['docker:shop_data 5000 0'];
      await save(DB);
      await settle();
      await decide(row(), { action: 'take_over', itemId: at(1), source: 'docker:shop_data' });
      await settle();
      (hosts[1] as Host).up = false;
      await settle(60_000);
      await move({ itemId: at(2), data: 'empty', serverOff: true });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', itemId: at(2), decision: null });
    });

    it('is asked again when the server left the swarm', async () => {
      await running();
      Object.assign(directory(1), { count: 2 });
      await pass();
      (hosts[1] as Host).up = false;
      await decide(row(), { action: 'accept' });
      const node = [...world.nodeRows.values()].find(({ itemId }) => itemId === at(1));

      world.nodeRows.delete(node?.id as string);
      await pass();
      expect(row().decision).toBeNull();
    });
  });

  describe('a move that cannot finish', () => {
    beforeEach(async () => {
      await running();
      (hosts[2] as Host).up = false;
      await move({ itemId: at(2), data: 'empty' });
      await settle();
      expect(row()).toMatchObject({ state: 'moving', reason: 'server_down' });
    });

    it('is cancelled while the old server has the data', async () => {
      await expect(move({ itemId: at(0), data: 'current' })).rejects.toMatchObject({ status: 400 });
      // As a move leaves it that was already at work.
      directory(1).held = true;
      await move({ itemId: at(1), data: 'current' });
      await settle();
      expect(row()).toMatchObject({ state: 'ready', itemId: at(1), decision: null });
      expect(directory(1)).toMatchObject({ data: 'filled', held: false });
      expect(await refusal(move({ itemId: at(1), data: 'current' }))).toMatchObject({ code: NOT_READY });
    });

    it('does not open older data that took its place meanwhile', async () => {
      Object.assign(directory(1), { count: 1, held: true });
      await move({ itemId: at(1), data: 'current' });
      await settle();
      expect(row()).toMatchObject({ state: 'outdated', decision: null });
    });

    it('is not cancelled any more once the old data is locked for good', async () => {
      Object.assign([...world.copyRows.values()][0] as object, { state: 'retired', held: true });
      expect(await refusal(move({ itemId: at(1), data: 'current' }))).toMatchObject({ code: NOT_READY });
      expect(row().decision).toMatchObject({ action: 'move' });
    });
  });

  describe('what was restored for a move that is over', () => {
    const copies = () =>
      [...world.copyRows.values()]
        .map(({ itemId, state }) => [hosts.findIndex((host) => host.id === itemId), state])
        .sort(([a], [b]) => Number(a) - Number(b));
    const restored = (host: number) =>
      hosts[host]?.volumes.set(row().id, { data: 'filled', count: 1_800_000_000, used: false, held: false, users: 0 });
    /** The target has the data, but does not answer the swarm any more. */
    const begin = async (dto: object = {}) => {
      restored(2);
      const dtoOf = { itemId: at(2), data: 'restored', ...dto };
      const { confirm } = await refusal(move(dtoOf));

      await tenant(async () => {
        await t.workloads.moveVolume(id, row().id, { ...dtoOf, confirm } as never, actor);
        (hosts[2] as Host).up = false;
      });
      await settle();
      expect(row()).toMatchObject({ state: 'moving', reason: 'server_down' });
      expect(copies()).toEqual([
        [1, 'ready'],
        [2, 'creating'],
      ]);
    };
    const eraseOld = async () => {
      const { confirm } = await refusal(tenant(() => t.workloads.deleteVolume(id, row().id, undefined, actor)));

      await tenant(() => t.workloads.deleteVolume(id, row().id, confirm, actor));
    };

    beforeEach(async () => await running());

    it('is locked, listed and deleted after a cancel', async () => {
      await begin();
      await move({ itemId: at(1), data: 'current' });
      expect(copies()).toEqual([
        [1, 'ready'],
        [2, 'retired'],
      ]);
      (hosts[2] as Host).up = true;
      await settle(60_000);
      await pass();
      expect(row()).toMatchObject({ state: 'ready', itemId: at(1) });
      expect(directory(2).held).toBe(true);
      await eraseOld();
      expect(hosts[2]?.volumes.has(row().id)).toBe(false);
      expect(directory(1).data).toBe('filled');
      expect(copies()).toEqual([[1, 'ready']]);
    });

    it('also after a cancel of a move from before the target was noted', async () => {
      await begin();

      for (const [key, copy] of world.copyRows) if (copy.itemId === at(2)) world.copyRows.delete(key);

      await move({ itemId: at(1), data: 'current' });
      expect(copies()).toEqual([
        [1, 'ready'],
        [2, 'retired'],
      ]);
    });

    it('does not hold up another move while its server is gone', async () => {
      await begin();
      await move({ itemId: at(0), data: 'empty' });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', itemId: at(0), decision: null });
      expect(copies()).toEqual([
        [0, 'ready'],
        [1, 'retired'],
        [2, 'retired'],
      ]);
      expect(directory(0).held).toBe(false);
    });

    it('the same when the old server is switched off', async () => {
      await begin();
      (hosts[1] as Host).up = false;
      await settle(60_000);
      await move({ itemId: at(0), data: 'empty', serverOff: true });
      await settle(60_000);
      expect(row()).toMatchObject({ state: 'ready', itemId: at(0), decision: null });
      expect(copies()).toEqual([
        [0, 'ready'],
        [1, 'retired'],
        [2, 'retired'],
      ]);

      // Both are locked as soon as they are back.
      for (const index of [1, 2]) (hosts[index] as Host).up = true;

      await pass();
      await pass();
      expect([directory(1).held, directory(2).held]).toEqual([true, true]);
    });
  });

  it('data that was being taken over before a move is listed as an old copy', async () => {
    (hosts[1] as Host).earlier = ['docker:shop_data 5000 0'];
    await save(DB);
    await settle();
    await decide(row(), { action: 'take_over', itemId: at(1), source: 'docker:shop_data' });
    (hosts[1] as Host).up = false;
    await settle(60_000);
    await move({ itemId: at(2), data: 'empty', serverOff: true });
    await settle(60_000);
    expect(row()).toMatchObject({ state: 'ready', itemId: at(2) });
    expect([...world.copyRows.values()].find(({ itemId }) => itemId === at(1))).toMatchObject({ state: 'retired' });
  });

  it('a confirmation only counts for the change it was shown for', async () => {
    await running();
    const node = [...world.nodeRows.values()].find(({ itemId }) => itemId === at(1))?.id as string;
    const drain = await refusal(tenant(() => t.service.updateNode(id, node, { availability: 'drain' }, actor)));

    expect(drain.code).toBe('CONTAINER_SWARM_LOCAL_DATA');

    for (const work of [
      () => t.service.dissolve(id, { force: true, confirm: drain.confirm }, actor),
      () => t.service.removeNode(id, node, { force: true, confirm: drain.confirm }, actor),
    ]) {
      expect((await refusal(tenant(work as () => Promise<unknown>))).code).toBe('CONTAINER_SWARM_LOCAL_DATA');
    }

    const gentle = await refusal(tenant(() => t.service.dissolve(id, {}, actor)));

    expect(
      (await refusal(tenant(() => t.service.dissolve(id, { force: true, confirm: gentle.confirm }, actor)))).code,
    ).toBe('CONTAINER_SWARM_LOCAL_DATA');
  });

  it('a stack that waits for old containers does not pull its images again and again', async () => {
    await running();
    directory(1).users = 1;
    const run = jest.spyOn(world, 'run');

    await tenant(() => t.workloads.redeployStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
    expect([...world.stackRows.values()][0]).toMatchObject({ state: 'blocked' });
    expect(run.mock.calls.filter(([, script]) => script.includes('docker pull'))).toEqual([]);
  });

  it('a folder on another server is newer than anything seen before', async () => {
    await running();
    await move({ itemId: at(2), data: 'empty' });
    await settle(60_000);
    // The folder has to be created once more: its data there would be older than the known one.
    Object.assign([...world.copyRows.values()].find(({ itemId }) => itemId === at(2)) as object, {
      state: 'creating',
      count: 0,
    });
    row().placedAt = null;
    hosts[2]?.volumes.delete(row().id);
    const known = Math.max(...[...world.copyRows.values()].map(({ count }) => count));

    await tenant(() => t.workloads.redeployStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
    expect(directory(2).count).toBe(known + 1);
  });
});
