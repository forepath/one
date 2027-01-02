import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmVolumeMovesService: kept data', () => {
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
});

describe('ContainerSwarmVolumeMovesService: local data of a swarm', () => {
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
  const update = async (composeYaml: string, choices?: object[]) => {
    const [stack] = (await get()).stacks;

    return await tenant(() =>
      t.stackActions.updateStack(id, stack?.id as string, { composeYaml, volumes: choices as never }, actor),
    );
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

  describe('another server', () => {
    it('is refused as a plain change of the stack', async () => {
      await running();
      await expect(update(DB, [{ key: 'data', itemId: hosts[2]?.id }])).rejects.toMatchObject(code('VOLUME_PINNED'));
      await update(DB, [{ key: 'data', itemId: hosts[1]?.id }]);
    });

    it('takes the volume only when it is idle and was restored there', async () => {
      await running();
      directory(1).users = 1;
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_IN_USE'));
      directory(1).users = 0;
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_NOT_RESTORED'));
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 1, used: true, held: false, users: 0 });
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_OLDER'));
      directory(2).count = 1_800_000_000;
      await move({ itemId: hosts[2]?.id, data: 'restored' });
      await settle();

      expect(world.log).toEqual(['pin rm 1', 'hold 1', 'accept 2', 'pin add 2']);
      expect(directory(1).held).toBe(true);
      expect(await volumes()).toMatchObject([{ state: 'ready', itemId: hosts[2]?.id }]);
    });

    it('needs the word that a dead server is off; when it returns, its copy stays locked', async () => {
      await running();
      (hosts[1] as Host).up = false;
      await pass();
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 9, used: true, held: false, users: 0 });
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_SERVER_OFF'));
      world.log = [];
      await move({ itemId: hosts[2]?.id, data: 'restored', serverOff: true });
      await settle();
      expect(world.log).toEqual(['pin rm 1', 'accept 2', 'pin add 2']);

      (hosts[1] as Host).up = true;
      directory(1).count = 4;
      await pass();
      expect(world.log.at(-1)).toBe('hold 1');
      expect(pinnedTo()).toEqual([2]);
      expect((await volumes())[0]?.copies).toMatchObject([{ state: 'retired' }, { state: 'ready' }]);
    });

    it('starts empty only when asked to', async () => {
      await running();
      await move({ itemId: hosts[2]?.id, data: 'empty' });
      await settle();
      expect(world.log).toEqual(['pin rm 1', 'hold 1', 'create 2', 'pin add 2']);
    });
  });

  it('shows how old restored data is before a move, and afterwards', async () => {
    await running();
    const volume = {
      data: 'filled' as const,
      count: 1_798_700_000,
      used: true,
      held: false,
      users: 0,
      restored: '1798700000 1798600000',
    };

    hosts[2]?.volumes.set(row().id, { ...volume });
    const dto = { itemId: hosts[2]?.id as string, data: 'restored' as const };
    const send = (confirm?: string) =>
      tenant(() => t.volumeActions.moveVolume(id, row().id, { ...dto, ...(confirm ? { confirm } : {}) }, actor));
    const dates = {
      restoredAt: new Date(1_798_700_000_000).toISOString(),
      backupAt: new Date(1_798_600_000_000).toISOString(),
    };
    const refusal = await send().catch((error) => error.response);

    expect(refusal).toMatchObject({ code: 'CONTAINER_SWARM_VOLUME_RESTORED', volumes: [{ key: 'data', ...dates }] });

    // Another backup was restored since.
    (hosts[2]?.volumes.get(row().id) as HostVolume).restored = '1798700000 1798500000';
    await expect(send(refusal.confirm)).rejects.toMatchObject(code('VOLUME_RESTORED'));
    (hosts[2]?.volumes.get(row().id) as HostVolume).restored = volume.restored;
    await send(refusal.confirm);
    await settle();
    expect((await volumes())[0]?.copies[1]).toMatchObject({ state: 'ready', ...dates });
  });
});
