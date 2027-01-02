import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmStackPreparationService: kept data', () => {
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
  const directory = (host: number, key = 'data') => hosts[host]?.volumes.get(row(key).id) as HostVolume;
  const save = async (composeYaml: string, volumes?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: volumes as never }, actor));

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

  it('a stack that waits for old containers does not pull its images again and again', async () => {
    await running();
    directory(1).users = 1;
    const run = jest.spyOn(world, 'run');

    await tenant(() => t.stackActions.redeployStack(id, [...world.stackRows.keys()][0] as string, actor));
    await settle();
    expect([...world.stackRows.values()][0]).toMatchObject({ state: 'blocked' });
    expect(run.mock.calls.filter(([, script]) => script.includes('docker pull'))).toEqual([]);
  });
});

describe('ContainerSwarmStackPreparationService: local data of a swarm', () => {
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

  it('creates and locks the directory first, then pins, then deploys', async () => {
    await save(DB);
    await settle();

    expect(world.log).toEqual(['create 1', 'pin add 1', 'deploy']);
    expect(await volumes()).toMatchObject([
      { key: 'data', stack: 'shop', services: ['shop_db'], itemId: hosts[1]?.id, state: 'ready', reason: null },
    ]);
    expect(world.deployed[0]).toContain(`node.labels.io.decabill.volume.${row().id}==1`);
    expect(world.deployed[0]).toContain('max_replicas_per_node: 1');
    expect(world.deployed[0]).toContain('order: stop-first');
    expect(world.deployed[0]).toContain('stop_grace_period: 2m0s');
  });

  it('stays down when the server cannot create the directory, and goes on by itself later', async () => {
    (hosts[1] as Host).createError = 63;
    await save(DB);
    await settle();

    expect(world.deployed).toEqual([]);
    expect(pinnedTo()).toEqual([]);
    expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
    expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'guard_missing' }]);

    (hosts[1] as Host).createError = undefined;
    await pass();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
  });
});
