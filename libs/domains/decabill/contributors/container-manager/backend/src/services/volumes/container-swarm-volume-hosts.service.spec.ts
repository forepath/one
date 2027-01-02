import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';

describe('ContainerSwarmVolumeHostsService: kept data', () => {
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
  const move = async (dto: object, volume = row()) =>
    await tenant(() => t.volumeActions.moveVolume(id, volume.id, dto as never, actor));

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

    await tenant(() => t.stackActions.redeployStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
    expect(directory(2).count).toBe(known + 1);
  });
});

describe('ContainerSwarmVolumeHostsService: local data of a swarm', () => {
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

  it('takes the time of a restore from the counter when there is no note', async () => {
    await running();
    directory(1).count = 5;
    await pass();
    expect((await volumes())[0]?.copies[0]?.restoredAt).toBeNull();
    const at = Math.floor(Date.now() / 1000) + 10;

    await settle(20_000);
    directory(1).count = at;
    await pass();
    expect((await volumes())[0]?.copies[0]).toMatchObject({
      restoredAt: new Date(at * 1000).toISOString(),
      backupAt: null,
    });
  });
});

it('names servers so that two of the same plan differ', () => {
  const server = (item: object) => ({ name: 'Managed server', item }) as never;

  expect(serverLabel(server({ hostname: 'brave-viper' }))).toBe('brave-viper');
  expect(serverLabel(server({ hostname: 'brave-viper', displayName: ' Database ' }))).toBe('Database');
  expect(serverLabel(server({}))).toBe('Managed server');
  expect(serverLabel(null)).toBe('server');
});
