import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmVolumePlacementService: kept data', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';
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
  const refusal = async (work: Promise<unknown>) =>
    await work.then(
      () => ({ code: 'accepted' }),
      ({ response }) => response,
    );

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

  describe('a server that could not be searched', () => {
    const EARLIER = 'docker:shop_data 5000 0';
    const shown = async () => (await tenant(() => t.volumeActions.listVolumes(id, actor)))[0];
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
        const service = t.volumeState;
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
        const { volumes } = t.rows;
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
        const storage = t.volumeQueries;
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
});

describe('ContainerSwarmVolumePlacementService: local data of a swarm', () => {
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
  /** Confirms what the answer shows about the restore. */
  const move = async (dto: object, index = 0) => {
    const volume = (await volumes())[index];
    const send = (extra: object = {}) =>
      tenant(() => t.volumeActions.moveVolume(id, volume?.id as string, { ...dto, ...extra } as never, actor));

    return await send().catch(async ({ response }) => {
      if (response?.code !== 'CONTAINER_SWARM_VOLUME_RESTORED') throw Object.assign(new Error(), { response });

      return await send({ confirm: response.confirm });
    });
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

  describe('the counter never falls', () => {
    it('after a start with an empty volume: the snapshot of before is outdated', async () => {
      await running();
      directory(1).count = 1_798_700_000;
      await pass();
      directory(1).data = 'none';
      await pass();
      await decide({ action: 'start_empty' });
      expect(directory(1).count).toBe(1_798_700_001);
      Object.assign(directory(1), { data: 'filled', used: true, count: 1_798_700_900 });
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);

      directory(1).count = 1_798_699_000;
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'outdated' }]);
      expect(pinnedTo()).toEqual([]);
    });

    it('after a move: the way back needs a restore', async () => {
      await running();
      directory(1).count = 5000;
      await pass();
      await move({ itemId: hosts[2]?.id, data: 'empty' });
      await settle();
      expect(directory(2).count).toBe(5001);
      Object.assign(directory(2), { data: 'filled', used: true, count: 5300 });
      await pass();

      for (const acceptOlder of [false, true]) {
        await expect(move({ itemId: hosts[1]?.id, data: 'restored', acceptOlder })).rejects.toMatchObject(
          code('VOLUME_NOT_RESTORED'),
        );
      }

      directory(1).count = 1_800_000_000;
      await move({ itemId: hosts[1]?.id, data: 'restored' });
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'ready', itemId: hosts[1]?.id }]);
    });

    it('not even when a target was emptied right after the look at it', async () => {
      await running();
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 1_798_700_000, used: true, held: false, users: 0 });
      await move({ itemId: hosts[2]?.id, data: 'restored' });
      Object.assign(directory(2), { data: 'empty', used: false });
      await settle();
      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'moving', reason: 'folder_empty' }]);
    });
  });
});
