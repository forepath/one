import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/data"] } }\nvolumes: { data: {} }';
const NOT_DELETED = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

describe('ContainerSwarmVolumeActionsService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const erase = async (confirm?: string, who = actor) =>
    await tenant(() => t.volumeActions.deleteVolume(id, row().id, confirm, who));
  const refusal = async (confirm?: string) =>
    await erase(confirm).then(
      () => {
        throw new Error('It was deleted');
      },
      ({ response }) => response,
    );
  const save = async (yaml = DB, volumes?: object[], name = 'shop') => {
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml: yaml, volumes: volumes as never }, actor));
    await settle();
  };
  const removeStack = async () => {
    const [stack] = [...world.stackRows.keys()];

    await tenant(() => t.stackActions.removeStack(id, stack as string, actor));
    await settle();
  };

  /** The second server has the data of a database. */
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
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
    await save();
    Object.assign(directory(1), { data: 'filled', used: true, count: 4, lastUsed: 1_798_700_000 });
    world.changeRows = [];
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  it('a suspended service is closed to customers, not to admins', async () => {
    await removeStack();
    (hosts[1] as Host).missing = ['suspended'];
    expect(await refusal()).toMatchObject({
      code: NOT_DELETED,
      reason: 'suspended',
      serverName: 'host-10.200.0.2',
    });
    const admin = { actorUserId: 'admin', asAdmin: true };
    const shown = await erase(undefined, admin).catch(({ response }) => response);

    expect(shown.code).toBe('CONTAINER_SWARM_VOLUME_DELETE');
    expect(await erase(shown.confirm, admin)).toEqual([]);
  });

  it('of a server that was deleted itself: only the entry is left', async () => {
    await removeStack();
    (hosts[1] as Host).up = false;
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'unreachable' });
    (hosts[1] as Host).deleted = true;
    const shown = await refusal();

    expect(shown.volumes[0].copies).toMatchObject([{ serverGone: true, lastUsedAt: null }]);
    expect(await erase(shown.confirm)).toEqual([]);
    expect(world.volumeRows.size).toBe(0);
  });

  it('only for the owner', async () => {
    await removeStack();
    await expect(erase(undefined, { userId: 'somebody', actorUserId: 'somebody' })).rejects.toMatchObject({
      status: 404,
    });
  });
});
