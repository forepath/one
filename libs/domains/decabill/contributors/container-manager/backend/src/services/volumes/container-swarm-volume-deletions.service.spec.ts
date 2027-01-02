import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/data"] } }\nvolumes: { data: {} }';
const NOT_DELETED = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

describe('ContainerSwarmVolumeDeletionsService', () => {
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

  it('an interrupted deletion does not keep the volume from being used', async () => {
    await removeStack();
    row().decision = { action: 'delete' };
    await tenant(() => t.reconciler.reconcile(id));
    expect(row().decision).toBeNull();
  });

  describe('a large folder', () => {
    beforeEach(async () => {
      await removeStack();
      (directory(1) as HostVolume).keep = [0, 71];
      (hosts[1] as Host).deletion = 71;
      const { confirm } = await refusal();

      expect(await erase(confirm)).toMatchObject([
        { state: 'waiting', reason: 'deleting', question: null, copies: [{ state: 'deleting' }] },
      ]);
      await settle();
      expect(row()).toMatchObject({ reason: 'deleting' });
      expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'deleting' });
    });

    it('goes on in the background, and its entry ends by itself', async () => {
      // Not seen for a while: nothing is known.
      (hosts[1] as Host).up = false;
      await settle(60_000);
      expect(world.volumeRows.size).toBe(1);
      Object.assign(hosts[1] as Host, { up: true, deletion: 0 });
      await tenant(() => t.reconciler.reconcile(id));
      expect([world.copyRows.size, world.volumeRows.size]).toEqual([0, 0]);
      expect(world.changeRows.map(({ kind }) => kind)).toContain('volume.deleted');
    });

    it('is shown again when the server could not delete all of it', async () => {
      (hosts[1] as Host).deletion = 1;
      await tenant(() => t.reconciler.reconcile(id));
      await settle();
      expect(row()).toMatchObject({ state: 'missing', decision: null });
      expect(await refusal()).toMatchObject({ code: 'CONTAINER_SWARM_VOLUME_DELETE' });
    });
  });

  describe('of a volume that moved', () => {
    const move = async (host: number, dto: object = {}) =>
      await tenant(() =>
        t.volumeActions.moveVolume(id, row().id, { itemId: hosts[host]?.id as string, data: 'empty', ...dto }, actor),
      );

    beforeEach(async () => {
      await move(2);
      await settle(120_000);
      Object.assign(directory(2), { data: 'filled', used: true, count: 9 });
      await tenant(() => t.reconciler.reconcile(id));
      await settle();
      expect(row()).toMatchObject({ state: 'ready', itemId: hosts[2]?.id });
    });

    it('a deletion that fails in the background does not end an open move', async () => {
      Object.assign(directory(1), { keep: [0, 71] });
      (hosts[1] as Host).deletion = 71;
      await erase((await refusal()).confirm);
      expect(await refusal()).toMatchObject({ code: NOT_DELETED, reason: 'deleting' });
      await move(0);
      // Its container does not end.
      directory(2).users = 1;
      await settle(10_000);
      expect(row()).toMatchObject({ state: 'moving', decision: { action: 'move' } });
      (hosts[1] as Host).deletion = 1;
      await tenant(() => t.reconciler.reconcile(id));
      await settle();
      expect(row().decision).toMatchObject({ action: 'move', itemId: hosts[0]?.id });
      expect([...world.copyRows.values()].find(({ itemId }) => itemId === hosts[1]?.id)?.state).toBe('retired');
      // It can still be cancelled.
      await move(2, { data: 'current' });
      await settle();
      expect(row()).toMatchObject({ state: 'ready', itemId: hosts[2]?.id, decision: null });
    });

    it('a volume that moves without a decision recovers', async () => {
      Object.assign(row(), { state: 'moving', decision: null });
      await tenant(() => t.reconciler.reconcile(id));
      expect(row()).toMatchObject({ state: 'ready', itemId: hosts[2]?.id });
    });

    it('the old copy stays while the one in use is not ready', async () => {
      const { confirm } = await refusal();

      Object.assign(directory(2), { data: 'none' });
      await tenant(() => t.reconciler.reconcile(id));
      expect(row().state).toBe('missing');

      for (const answer of [undefined, confirm]) {
        expect(await refusal(answer)).toMatchObject({ code: NOT_DELETED, reason: 'last_copy' });
      }

      expect(directory(1)).toBeDefined();
    });

    it.each<[string, () => void]>([
      ['its folder vanished', () => Object.assign(directory(2), { data: 'none' })],
      ['its folder was emptied', () => Object.assign(directory(2), { data: 'empty', used: false })],
      ['it is older than before', () => Object.assign(directory(2), { count: 3 })],
      ['its server is silent', () => Object.assign(hosts[2] as Host, { up: false })],
    ])('the old copy stays when the one in use is lost since the last pass: %s', async (_name, happens) => {
      const { confirm } = await refusal();

      happens();
      expect(row().state).toBe('ready');

      for (const answer of [undefined, confirm]) {
        expect(await refusal(answer)).toMatchObject({ code: NOT_DELETED, reason: 'last_copy' });
      }

      expect(directory(1)).toBeDefined();
      expect(row().decision).toBeNull();
    });
  });
});
