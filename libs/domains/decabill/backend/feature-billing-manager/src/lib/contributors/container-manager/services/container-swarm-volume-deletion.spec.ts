import { runWithTenantId } from '@forepath/shared/backend';

import type { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import { actor, type Host, type HostVolume, NETWORK, setup, World } from '../utils/__fixtures__/swarm-world';

import { serverLabel } from './container-swarm-volume-hosts.service';

const DB = 'services: { db: { image: postgres, volumes: ["data:/data"] } }\nvolumes: { data: {} }';
const NOT_DELETED = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

it('names servers so that two of the same plan differ', () => {
  const server = (item: object) => ({ name: 'Managed server', item }) as never;

  expect(serverLabel(server({ hostname: 'brave-viper' }))).toBe('brave-viper');
  expect(serverLabel(server({ hostname: 'brave-viper', displayName: ' Database ' }))).toBe('Database');
  expect(serverLabel(server({}))).toBe('Managed server');
  expect(serverLabel(null)).toBe('server');
});

describe('deleting data of a swarm', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const erase = async (confirm?: string, who = actor) =>
    await tenant(() => t.workloads.deleteVolume(id, row().id, confirm, who));
  const refusal = async (confirm?: string) =>
    await erase(confirm).then(
      () => {
        throw new Error('It was deleted');
      },
      ({ response }) => response,
    );
  const save = async (yaml = DB, volumes?: object[], name = 'shop') => {
    await tenant(() => t.workloads.createStack(id, { name, composeYaml: yaml, volumes: volumes as never }, actor));
    await settle();
  };
  const removeStack = async () => {
    const [stack] = [...world.stackRows.keys()];

    await tenant(() => t.workloads.removeStack(id, stack as string, actor));
    await settle();
  };

  /** The second server has the data of a database. */
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    hosts = ['a', 'b', 'c'].map((name) => world.host(name));
    ({ id } = await tenant(() =>
      t.service.create(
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
    t.reconciler.onModuleDestroy();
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
    const list = t.workloads['storage']['volumes'].findBySwarmId;

    t.workloads['storage']['volumes'].findBySwarmId = async (swarmId: string) => {
      const rows = await list(swarmId);

      kept.decision = { action: 'delete' };

      return rows;
    };

    await expect(save(DB)).rejects.toMatchObject({ response: { code: 'CONTAINER_SWARM_VOLUME_CHANGED' } });
    expect(world.stackRows.size).toBe(0);
    t.workloads['storage']['volumes'].findBySwarmId = list;
    row().decision = null;

    const claim = t.workloads['storage']['volumes'].claimDeletion;

    t.workloads['storage']['volumes'].claimDeletion = async (volumeId: string, unused: boolean) => {
      row().users = [{ stack: 'shop', service: 'db', target: '/data', constraints: [] }];

      return await claim(volumeId, unused);
    };

    expect(await refusal(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'changing' });
    expect(directory(1)).toBeDefined();
  });

  it('an interrupted deletion does not keep the volume from being used', async () => {
    await removeStack();
    row().decision = { action: 'delete' };
    await tenant(() => t.reconciler.reconcile(id));
    expect(row().decision).toBeNull();
  });

  it('of a volume in use only deletes what it left on its old server', async () => {
    await tenant(() => t.workloads.moveVolume(id, row().id, { itemId: hosts[2]?.id as string, data: 'empty' }, actor));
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
        t.workloads.moveVolume(id, row().id, { itemId: hosts[host]?.id as string, data: 'empty', ...dto }, actor),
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

  describe('of a volume that never started', () => {
    const EARLIER = 'docker:web_www 5000 0';
    const WEB = 'services: { web: { image: web, volumes: ["www:/www"] } }\nvolumes: { www: {} }';
    const kept = () => [...world.volumeRows.values()][1] as ContainerSwarmVolumeEntity;
    const at = (host: number) => hosts[host]?.id as string;
    const drop = async (confirm?: string) =>
      await tenant(() => t.workloads.deleteVolume(id, kept().id, confirm, actor));
    const refused = async (confirm?: string) =>
      await drop(confirm).then(
        () => null,
        ({ response }) => response,
      );
    const decide = async (dto: object) => {
      const shown = (await tenant(() => t.workloads.listVolumes(id, actor))).find((entry) => entry.id === kept().id);

      await tenant(() =>
        t.workloads.decideVolume(id, kept().id, { question: shown?.question, ...dto } as never, actor),
      );
    };
    const removeWeb = async () => {
      const stack = [...world.stackRows.values()].find(({ name }) => name === 'web');

      await tenant(() => t.workloads.removeStack(id, stack?.id as string, actor));
      await settle();
    };

    /** The third server is down for good; the second one has earlier data. */
    beforeEach(async () => {
      (hosts[1] as Host).earlier = [EARLIER];
      (hosts[2] as Host).up = false;
      await save(WEB, [{ key: 'www', itemId: at(1) }], 'web');
      await settle(60_000);
      expect(kept()).toMatchObject({ state: 'question', placedAt: null });
    });

    it('an answer to start empty ends with its stack, and the entry can be deleted', async () => {
      await decide({ action: 'start_empty' });
      expect(kept().decision).toMatchObject({ action: 'start_empty' });
      await removeWeb();
      expect(kept()).toMatchObject({ users: [], decision: null, state: 'question', reason: 'found_data' });
      // Without a service there is nothing to decide.
      expect((await tenant(() => t.workloads.listVolumes(id, actor)))[1]?.question).toBeNull();
      const { code, confirm } = await refused();

      expect(code).toBe('CONTAINER_SWARM_VOLUME_DELETE');
      await drop(confirm);
      expect(world.volumeRows.size).toBe(1);
    });

    it('a stack with the same names asks again', async () => {
      await decide({ action: 'start_empty' });
      await removeWeb();
      await save(WEB, [{ key: 'www', itemId: at(1) }], 'web');
      await settle(60_000);
      expect(world.volumeRows.size).toBe(2);
      expect(kept()).toMatchObject({ state: 'question', users: [{ stack: 'web' }], decision: null, placedAt: null });
    });

    it('data that is taken over from a server that never returns can be left', async () => {
      await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
      (hosts[1] as Host).up = false;
      await settle(60_000);
      await removeWeb();
      expect(kept()).toMatchObject({ decision: { action: 'take_over' }, state: 'copying', users: [] });
      const { code, confirm, volumes } = await refused();

      expect([code, volumes?.[0]?.copies]).toEqual(['CONTAINER_SWARM_VOLUME_DELETE', []]);
      // Something may be left there: the customer is told before.
      expect(volumes[0]).toMatchObject({
        skipped: [{ itemId: at(1), serverName: 'host-10.200.0.2' }],
        directory: `/var/lib/decabill/volumes/${kept().id}`,
      });
      await drop(confirm);
      expect(world.volumeRows.size).toBe(1);
    });

    describe('and is moved', () => {
      const move = async (host: number, dto: object = {}) =>
        await tenant(() =>
          t.workloads.moveVolume(id, kept().id, { itemId: at(host), data: 'empty', ...dto } as never, actor),
        );

      beforeEach(async () => {
        await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
        (hosts[1] as Host).up = false;
        await settle(60_000);
      });

      it('only while a service uses it', async () => {
        await removeWeb();

        for (const dto of [{ serverOff: true }, { data: 'current' }]) {
          await expect(move(0, dto)).rejects.toMatchObject({
            response: { code: 'CONTAINER_SWARM_VOLUME_NOT_READY', message: expect.stringContaining('delete it') },
          });
        }

        expect(kept().decision).toMatchObject({ action: 'take_over' });
      });

      it.each([
        ['move', { action: 'move', data: 'empty', serverOff: true }],
        ['restored', { action: 'move', data: 'restored', serverOff: true }],
        ['cancelled', { action: 'accept', itemIds: [] }],
      ])('an entry that is in there already can be deleted: %s', async (_name, decision) => {
        await removeWeb();
        // The target is silent as well.
        Object.assign(kept(), { state: 'moving', decision: { ...decision, itemId: at(2) } });
        const { code, confirm } = await refused();

        expect(code).toBe('CONTAINER_SWARM_VOLUME_DELETE');
        await drop(confirm);
        expect(world.volumeRows.size).toBe(1);
      });

      it('what the target has is shown and goes too', async () => {
        await removeWeb();
        Object.assign(kept(), {
          state: 'moving',
          decision: { action: 'move', itemId: at(0), data: 'restored', serverOff: true },
        });
        const { id: volumeId } = kept();

        hosts[0]?.volumes.set(volumeId, { data: 'filled', count: 3, used: false, held: false, users: 0 });
        const { confirm, volumes } = await refused();

        expect(volumes[0].copies).toMatchObject([{ itemId: at(0) }]);
        await drop(confirm);
        expect(hosts[0]?.volumes.has(volumeId)).toBe(false);
      });
    });

    it('a suspended server is named, not asked', async () => {
      (hosts[1] as Host).copy = 'running';
      await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
      await removeWeb();
      const open = await refused();

      expect(open.volumes[0]).toMatchObject({ copies: [{ itemId: at(1) }], skipped: [] });
      (hosts[1] as Host).missing = ['suspended'];
      // Not what was confirmed.
      const { code, volumes, confirm } = await refused(open.confirm);

      expect([code, volumes[0].copies]).toEqual(['CONTAINER_SWARM_VOLUME_DELETE', []]);
      expect(volumes[0].skipped).toMatchObject([{ itemId: at(1) }]);
      await drop(confirm);
      expect(world.volumeRows.size).toBe(1);
    });

    describe('a large copy that was begun', () => {
      let volumeId: string;

      beforeEach(async () => {
        (hosts[1] as Host).copy = 'running';
        await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
        await removeWeb();
        volumeId = kept().id;
        hosts[1]?.volumes.set(volumeId, {
          data: 'filled',
          count: 0,
          used: false,
          held: false,
          users: 0,
          keep: [0, 71],
        });
        (hosts[1] as Host).deletion = 71;
        await drop((await refused()).confirm);
      });

      it('keeps its entry until the server is done', async () => {
        expect(kept()).toMatchObject({ state: 'waiting', reason: 'deleting' });
        expect(await refused()).toMatchObject({ code: NOT_DELETED, reason: 'deleting' });
        await settle();
        expect(world.volumeRows.size).toBe(2);
        (hosts[1] as Host).deletion = 0;
        await tenant(() => t.reconciler.reconcile(id));
        expect(world.volumeRows.size).toBe(1);
        expect([...world.copyRows.values()].some((copy) => copy.volumeId === volumeId)).toBe(false);
      });

      it('can be deleted again when that failed', async () => {
        (hosts[1] as Host).deletion = 1;
        await tenant(() => t.reconciler.reconcile(id));
        await settle();
        expect(kept()).toMatchObject({ decision: null, placedAt: null });
        expect((await refused()).volumes[0].copies).toMatchObject([{ itemId: at(1), state: 'creating' }]);
      });
    });

    it('a deletion that ends in the middle does not forget the copy', async () => {
      (hosts[1] as Host).copy = 'running';
      await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
      await removeWeb();
      const { confirm } = await refused();
      const { id: volumeId } = kept();
      const hostsService = t.storage['hosts'];
      const erase = hostsService.delete.bind(hostsService);
      let state = '';

      // The API ends here: this is all the next pass finds.
      hostsService.delete = async (server, volume, remove) => {
        if (remove)
          state = JSON.stringify([kept(), [...world.copyRows.values()].filter((c) => c.volumeId === volumeId)]);

        return await erase(server, volume, remove);
      };

      await drop(confirm);
      hostsService.delete = erase;
      const [volume, copies] = JSON.parse(state);

      expect(volume.decision).toEqual({ action: 'delete' });
      world.volumeRows.set(volumeId, volume);
      copies.forEach((copy: { id: string }) => world.copyRows.set(copy.id, copy as never));
      await tenant(() => t.reconciler.reconcile(id));
      expect((await refused()).volumes[0].copies).toMatchObject([{ itemId: at(1) }]);
    });

    it('while the copy runs it stays; afterwards the copy goes as well', async () => {
      (hosts[1] as Host).copy = 'running';
      await decide({ action: 'take_over', itemId: at(1), source: 'docker:web_www' });
      await removeWeb();
      const { id: volumeId, decision } = kept();
      const copy = { data: 'filled', count: 0, used: false, held: false, users: 0, keep: [74, 0] } as HostVolume;

      hosts[1]?.volumes.set(volumeId, copy);
      expect(await refused()).toMatchObject({ code: NOT_DELETED, reason: 'changing' });
      copy.keep = [0, 1];
      const { confirm, volumes } = await refused();

      expect(volumes[0].copies).toMatchObject([{ itemId: at(1), state: 'creating' }]);
      // A failure does not forget what is going on.
      expect(await refused(confirm)).toMatchObject({ code: NOT_DELETED, reason: 'failed' });
      expect(kept().decision).toEqual(decision);
      copy.keep = [0, 0];
      await drop(confirm);
      expect(hosts[1]?.volumes.has(volumeId)).toBe(false);
      expect(world.volumeRows.size).toBe(1);
    });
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
