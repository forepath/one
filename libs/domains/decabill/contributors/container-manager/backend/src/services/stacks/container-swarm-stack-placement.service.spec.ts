import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmStackPlacementService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const volumes = async () => await tenant(() => t.volumeActions.listVolumes(id, actor));
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
  const code = (value: string) => ({ response: { code: `CONTAINER_SWARM_${value}` } });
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

  it('narrows the placement rules of the file to one server, or refuses a server they exclude', async () => {
    const file = `services: { db: { image: x, volumes: ["data:/d"], deploy: { placement: { constraints: ["node.hostname==host-${hosts[2]?.address}"] } } } }\nvolumes: { data: {} }`;

    await expect(save(file, [{ key: 'data', itemId: hosts[1]?.id }])).rejects.toMatchObject(code('VOLUME_PLACEMENT'));
    await save(file);
    await settle();
    expect(pinnedTo()).toEqual([2]);
    expect(world.deployed[0]).toContain('node.hostname==');
  });

  it('puts services that share a volume on one server, and refuses to split them', async () => {
    const file =
      'services: { db: { image: x, volumes: ["data:/d", "one:/1"] }, backup: { image: y, volumes: ["data:/d", "two:/2"] } }\nvolumes: { data: {}, one: {}, two: {} }';

    await expect(
      save(file, [
        { key: 'one', itemId: hosts[1]?.id },
        { key: 'two', itemId: hosts[2]?.id },
      ]),
    ).rejects.toMatchObject(code('VOLUME_PLACEMENT'));
    await save(file, [{ key: 'two', itemId: hosts[2]?.id }]);
    await settle();
    expect((await volumes()).map(({ itemId }) => itemId)).toEqual([hosts[2]?.id, hosts[2]?.id, hosts[2]?.id]);
  });
});
