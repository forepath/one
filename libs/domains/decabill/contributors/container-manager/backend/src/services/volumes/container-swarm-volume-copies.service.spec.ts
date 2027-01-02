import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmVolumeCopiesService', () => {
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
        await t.volumeActions.moveVolume(id, row().id, { ...dtoOf, confirm } as never, actor);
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
      const { confirm } = await refusal(tenant(() => t.volumeActions.deleteVolume(id, row().id, undefined, actor)));

      await tenant(() => t.volumeActions.deleteVolume(id, row().id, confirm, actor));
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
});
