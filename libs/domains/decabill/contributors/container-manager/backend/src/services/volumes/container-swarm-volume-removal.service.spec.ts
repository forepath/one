import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/data"] } }\nvolumes: { data: {} }';
const NOT_DELETED = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

describe('ContainerSwarmVolumeRemovalService', () => {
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

  it('shows what goes, and deletes exactly that after a confirmation', async () => {
    await removeStack();
    const { id: volumeId } = row();
    const shown = await refusal();

    expect(shown).toMatchObject({
      code: 'CONTAINER_SWARM_VOLUME_DELETE',
      volumes: [
        {
          id: volumeId,
          key: 'data',
          path: null,
          entry: true,
          copies: [{ itemId: hosts[1]?.id, state: 'ready', lastUsedAt: new Date(1_798_700_000_000).toISOString() }],
        },
      ],
    });
    expect(directory(1)).toBeDefined();

    // Used again since.
    directory(1).lastUsed = 1_798_700_300;
    const again = await refusal(shown.confirm);

    expect(again.code).toBe('CONTAINER_SWARM_VOLUME_DELETE');
    expect(again.confirm).not.toBe(shown.confirm);
    expect(await erase(again.confirm)).toEqual([]);
    expect(hosts[1]?.volumes.has(volumeId)).toBe(false);
    expect([world.copyRows.size, world.volumeRows.size]).toEqual([0, 0]);
    expect(world.changeRows.filter(({ kind }) => kind === 'volume.delete')).toMatchObject([
      { details: { volume: 'data', node: 'host-10.200.0.2' } },
    ]);
    await settle();
    expect(world.cluster.some(({ labels }) => labels.has(volumeId))).toBe(false);
  });

  it('refuses data a stack, a service of somebody else or a container uses', async () => {
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'in_use', usedBy: 'shop_db' });
    await removeStack();
    world.volumeServices = ['by_hand'];
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'in_use', usedBy: 'by_hand' });
    world.volumeServices = [];
    directory(1).keep = [64, 0];
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'in_use' });
    directory(1).keep = [67, 0];
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'restoring' });
    row().decision = { action: 'accept', itemIds: [] };
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'changing' });
    expect(world.log).not.toContain('delete 1');
  });

  it('needs a manager to know that no service has it', async () => {
    await removeStack();
    (hosts[0] as Host).up = false;
    expect(await refusal()).toMatchObject({ code: 'CONTAINER_SWARM_NOT_RUNNING' });
  });

  it('never reports data as deleted that may still be there', async () => {
    await removeStack();
    const { confirm } = await refusal();

    (hosts[1] as Host).up = false;
    expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'unreachable' });
    (hosts[1] as Host).up = true;

    for (const [code, reason] of [
      [75, 'backup'],
      [1, 'failed'],
      [64, 'in_use'],
    ] as const) {
      directory(1).keep = [0, code];
      expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason });
      expect(row()).toMatchObject({ decision: null });
      expect(world.copyRows.size).toBe(1);
    }

    expect(world.changeRows.filter(({ kind }) => kind === 'volume.delete')).toEqual([]);
  });

  it('a stack that takes the volume at the same moment wins, or is refused', async () => {
    await removeStack();
    const { confirm } = await refusal();
    const kept = row();
    // Claimed: the save sees it only now.
    const list = t.rows.volumes.listBySwarmId;

    t.rows.volumes.listBySwarmId = async (swarmId: string) => {
      const rows = await list(swarmId);

      kept.decision = { action: 'delete' };

      return rows;
    };

    await expect(save(DB)).rejects.toMatchObject({ response: { code: 'CONTAINER_SWARM_VOLUME_CHANGED' } });
    expect(world.stackRows.size).toBe(0);
    t.rows.volumes.listBySwarmId = list;
    row().decision = null;

    const claim = t.rows.volumes.claimDeletion;

    t.rows.volumes.claimDeletion = async (volumeId: string, unused: boolean) => {
      row().users = [{ stack: 'shop', service: 'db', target: '/data', constraints: [] }];

      return await claim(volumeId, unused);
    };

    expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'changing' });
    expect(directory(1)).toBeDefined();
  });

  it('of a volume in use only deletes what it left on its old server', async () => {
    await tenant(() =>
      t.volumeActions.moveVolume(id, row().id, { itemId: hosts[2]?.id as string, data: 'empty' }, actor),
    );
    await settle(120_000);
    expect(row()).toMatchObject({ state: 'ready', itemId: hosts[2]?.id });
    // Started empty, and nothing was written yet.
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'last_copy' });
    Object.assign(directory(2), { data: 'filled', used: true });
    const shown = await refusal();

    expect(shown.volumes).toMatchObject([{ entry: false, copies: [{ itemId: hosts[1]?.id, state: 'retired' }] }]);
    expect(await erase(shown.confirm)).toMatchObject([
      { state: 'ready', services: ['shop_db'], copies: [{ itemId: hosts[2]?.id }] },
    ]);
    expect(directory(1)).toBeUndefined();
    expect(directory(2)).toBeDefined();
    expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'in_use' });
  });

  it('says that nothing was deleted when Docker cannot tell, and where data is that could not go back', async () => {
    await removeStack();
    const { confirm } = await refusal();

    directory(1).keep = [0, 76];
    expect(await refusal(confirm)).toMatchObject({
      reason: 'unclear',
      message: expect.stringContaining('nothing was'),
    });
    directory(1).keep = [0, 77];
    expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'set_aside' });
    expect(world.volumeRows.size).toBe(1);
  });

  it('says that it does not know when the connection ends during the deletion', async () => {
    await removeStack();
    const { confirm } = await refusal();

    directory(1).keep = [0, 255];
    expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'unconfirmed' });
    expect(world.volumeRows.size).toBe(1);
  });
});
