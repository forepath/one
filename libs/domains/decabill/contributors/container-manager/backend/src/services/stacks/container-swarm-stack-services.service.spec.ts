import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';

describe('ContainerSwarmStackServicesService', () => {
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
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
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

  it('checks scale and restart of any service', async () => {
    await running();
    const service = 'abcdefghijklmnopqrstuvwxy';
    const spec = (mounts: object[], constraints: string[] = []) => ({
      Name: 'shop_db',
      TaskTemplate: { ContainerSpec: { Mounts: mounts }, Placement: { Constraints: constraints } },
    });
    const volume = row().id;
    const managed = {
      Type: 'volume',
      Source: `dcb_${volume.replaceAll('-', '')}`,
      VolumeOptions: { DriverConfig: { Options: { device: `/var/lib/decabill/volumes/${volume}/mount` } } },
    };
    const pin = [`node.labels.io.decabill.volume.${volume}==1`];
    const scale = (replicas: number) => tenant(() => t.stackServices.scaleService(id, service, replicas, actor));
    const restart = () => tenant(() => t.stackServices.restartService(id, service, actor));

    world.serviceSpec = spec([managed], pin);
    await expect(scale(2)).rejects.toMatchObject(code('VOLUME_REPLICAS'));
    await scale(0);
    await restart();

    world.serviceSpec = spec([managed]);
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));
    world.serviceSpec = spec([{ Type: 'volume', Source: 'plain' }]);
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));
    await scale(0);

    world.serviceSpec = spec([managed], pin);
    directory(1).data = 'none';
    await pass();
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));

    world.serviceSpec = spec([]);
    await scale(5);
  });
});
