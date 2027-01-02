import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host, HostVolume } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

const DB = 'services: { db: { image: postgres, volumes: ["data:/data"] } }\nvolumes: { data: {} }';
const NOT_DELETED = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

describe('ContainerSwarmVolumesService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const save = async (yaml = DB, volumes?: object[], name = 'shop') => {
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml: yaml, volumes: volumes as never }, actor));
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

  describe('of a volume that never started', () => {
    const EARLIER = 'docker:web_www 5000 0';
    const WEB = 'services: { web: { image: web, volumes: ["www:/www"] } }\nvolumes: { www: {} }';
    const kept = () => [...world.volumeRows.values()][1] as ContainerSwarmVolumeEntity;
    const at = (host: number) => hosts[host]?.id as string;
    const drop = async (confirm?: string) =>
      await tenant(() => t.volumeActions.deleteVolume(id, kept().id, confirm, actor));
    const refused = async (confirm?: string) =>
      await drop(confirm).then(
        () => null,
        ({ response }) => response,
      );
    const decide = async (dto: object) => {
      const shown = (await tenant(() => t.volumeActions.listVolumes(id, actor))).find(
        (entry) => entry.id === kept().id,
      );

      await tenant(() =>
        t.volumeActions.decideVolume(id, kept().id, { question: shown?.question, ...dto } as never, actor),
      );
    };
    const removeWeb = async () => {
      const stack = [...world.stackRows.values()].find(({ name }) => name === 'web');

      await tenant(() => t.stackActions.removeStack(id, stack?.id as string, actor));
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
      expect((await tenant(() => t.volumeActions.listVolumes(id, actor)))[1]?.question).toBeNull();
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
          t.volumeActions.moveVolume(id, kept().id, { itemId: at(host), data: 'empty', ...dto } as never, actor),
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
      const hostsService = t.volumeHosts;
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
});
