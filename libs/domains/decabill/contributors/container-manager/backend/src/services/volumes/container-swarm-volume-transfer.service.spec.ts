import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmVolumeTransferService: kept data', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/d"] } }\nvolumes: { data: {} }';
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
});

describe('ContainerSwarmVolumeTransferService: local data of a swarm', () => {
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

  describe('never two containers with the same data', () => {
    it('a renamed stack waits for the containers of the old one, and says when that takes long', async () => {
      await running();
      const kept = row().id;

      directory(1).users = 1;
      world.stopping = true;
      await remove();
      await settle();
      expect((await get()).stacks).toMatchObject([{ state: 'removing', error: expect.stringContaining('stopping') }]);
      await save(DB, [{ key: 'data', volumeId: kept }], 'shop2');
      world.stopping = false;
      await settle();
      expect(world.log).not.toContain('deploy');
      expect((await get()).stacks).toMatchObject([
        { name: 'shop2', state: 'blocked', error: expect.stringContaining('still used by the container old_db.1') },
      ]);
      expect(world.notices).toEqual([]);

      await settle(6 * 60_000);
      await pass();
      await pass();
      expect(world.log).not.toContain('deploy');
      expect(world.notices.filter((notice) => notice === 'swarm_stack_failed')).toHaveLength(1);

      directory(1).users = 0;
      await pass();
      expect(world.log.at(-1)).toBe('deploy');
      expect((await get()).stacks).toMatchObject([{ name: 'shop2', state: 'deployed', error: null }]);
    });

    it('a move looks at every volume that goes along', async () => {
      await save(
        'services: { x: { image: a, volumes: ["one:/1", "two:/2"] }, y: { image: a, volumes: ["two:/2"] } }\nvolumes: { one: {}, two: {} }',
      );
      await settle();
      const [one, two] = [...world.volumeRows.values()] as ContainerSwarmVolumeEntity[];
      const at = hosts.findIndex((host) => host.id === one?.itemId);
      const target = hosts.findIndex((_, index) => index !== at);

      for (const volume of [one, two]) {
        Object.assign(hosts[at]?.volumes.get(volume?.id as string) as HostVolume, { data: 'filled', used: true });
        hosts[target]?.volumes.set(volume?.id as string, {
          data: 'filled',
          count: 1_798_700_000,
          used: true,
          held: false,
          users: 0,
        });
      }

      (hosts[at]?.volumes.get(two?.id as string) as HostVolume).users = 1;
      await expect(move({ itemId: hosts[target]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_IN_USE'));
      expect(world.log).not.toContain('pin rm 1');
    });
  });
});
