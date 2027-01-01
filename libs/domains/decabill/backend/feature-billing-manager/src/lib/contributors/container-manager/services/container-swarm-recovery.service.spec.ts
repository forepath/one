import { runWithTenantId } from '@forepath/shared/backend';

import type { SwarmRecoveryDto } from '../dto/container-swarm.dto';
import { actor, COMPOSE, type DockerNode, type Host, NETWORK, setup, World } from '../utils/__fixtures__/swarm-world';

/** Managers that are demoted or lost, and the way back after the majority is gone. */
describe('managers of a swarm', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.reconciler.onModuleDestroy();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 20_000) => void (await jest.advanceTimersByTimeAsync(ms));
  const job = async () => {
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();
  };
  const get = async (id: string) => await tenant(() => t.service.get(id, actor));
  const kinds = () => world.changeRows.map(({ kind, status }) => `${kind} ${status}`);
  const refused = (code: string, more: object = {}) => ({ response: expect.objectContaining({ code, ...more }) });

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const { id } = await tenant(() =>
      t.service.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: hosts.map((host, index) => world.assign(host, index < managers ? 'manager' : 'worker')),
        },
        actor,
      ),
    );

    await settle(60_000);

    const ids = (await get(id)).nodes.map((node) => node.id);

    world.log.length = 0;
    world.notices.length = 0;
    world.changeRows.length = 0;

    return { id, hosts: hosts as [Host, Host, Host, Host], ids: ids as [string, string, string, string] };
  }

  const demote = async (id: string, node: string) =>
    await tenant(() => t.service.updateNode(id, node, { role: 'worker' }, actor));

  describe('demotion', () => {
    it('is done once Docker has stopped the manager of the server, also after a restart of Decabill', async () => {
      const { id, ids } = await running(3, 0);

      world.demoted = 52;
      await demote(id, ids[0]);
      await settle();
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'manager' });
      expect(kinds()).toEqual(['node.update done']);

      t.reconciler.onModuleDestroy();
      world.demoted = null;
      await job();
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'worker', reason: null });
      expect(kinds()).toEqual(['node.update done', 'node.changed done']);
    });

    it('makes a server that goes away in between a manager again until it is back', async () => {
      const { id, hosts, ids } = await running(3, 0);

      world.demoted = 255;
      await demote(id, ids[0]);
      await settle(1_000);
      hosts[0].up = false;
      await settle();
      expect(world.cluster[0]).toMatchObject({ role: 'manager' });
      expect((await get(id)).nodes[0]).toMatchObject({ role: 'worker', actualRole: 'manager', state: 'unreachable' });

      hosts[0].up = true;
      (world.cluster[0] as DockerNode).voter = true;
      world.demoted = null;
      await job();
      expect(world.cluster[0]).toMatchObject({ role: 'worker', voter: false });
      expect((await get(id)).nodes[0]).toMatchObject({ actualRole: 'worker', state: 'ready' });
    });

    it('refuses whatever would cost the others their majority', async () => {
      const { id, hosts, ids } = await running(3, 0);

      world.demoted = 52;
      await demote(id, ids[0]);
      await settle();
      await expect(demote(id, ids[1])).rejects.toMatchObject(refused('CONTAINER_SWARM_MAJORITY'));
      await expect(tenant(() => t.service.removeNode(id, ids[1], {}, actor))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_MAJORITY'),
      );

      world.demoted = null;
      await settle();
      hosts[2].up = false;
      await job();
      // Two managers are left and one of them is off: the swarm cannot be managed any more.
      expect((await get(id)).state).toBe('unreachable');
      await expect(demote(id, ids[2])).rejects.toMatchObject(refused('CONTAINER_SWARM_MANAGER_DOWN'));
    });

    it('waits for the vote of a new manager that replaces the old one', async () => {
      const { id, ids } = await running(1, 1);

      await tenant(() => t.service.updateNode(id, ids[1], { role: 'manager' }, actor));
      await settle();
      (world.cluster[1] as DockerNode).voter = false;
      await demote(id, ids[0]);
      await settle(5_000);
      expect(world.cluster[0]).toMatchObject({ role: 'manager', voter: true });

      (world.cluster[1] as DockerNode).voter = true;
      await settle();
      expect((await get(id)).nodes.map(({ actualRole }) => actualRole)).toEqual(['worker', 'manager']);
    });

    it('a manager only leaves after it lost its vote', async () => {
      const { id, ids } = await running(3, 0);

      world.demoted = 52;
      await tenant(() => t.service.removeNode(id, ids[2], {}, actor));
      await settle();
      expect(world.log).not.toContain('leave');
      world.demoted = null;
      await settle();
      expect(world.log.slice(-3)).toEqual(['leave', 'rm', 'rotate']);
      expect((await get(id)).nodes).toHaveLength(2);
    });
  });

  describe('recovery', () => {
    const options = async (id: string) => await tenant(() => t.service.recoveryOptions(id, actor));
    const recover = async (id: string, nodeId: string, confirm?: string | null) =>
      await tenant(() => t.service.recover(id, { nodeId, confirm: confirm ?? undefined }, actor));
    const confirmOf = (offer: SwarmRecoveryDto, nodeId: string) =>
      offer.managers.find((manager) => manager.nodeId === nodeId)?.confirm;
    /** Chosen as the page does it. */
    const choose = async (id: string, nodeId: string) =>
      await recover(id, nodeId, confirmOf(await options(id), nodeId));
    const reasons = async (id: string) => (await get(id)).nodes.map(({ reason }) => reason);
    const remove = async (id: string, node: string, more: object = {}) =>
      await tenant(() => t.service.removeNode(id, node, { force: true, ...more }, actor));

    /** Managers of which only the first answers. */
    async function lost(managers = 3, workers = 0) {
      const swarm = await running(managers, workers);

      for (const host of swarm.hosts.slice(1, managers)) host.up = false;

      await job();

      return swarm;
    }

    it('starts the swarm again with the manager that is left; the others join again', async () => {
      const { id, hosts, ids } = await running(3, 1);

      await tenant(() => t.workloads.createStack(id, { name: 'web', composeYaml: COMPOSE }, actor));
      await settle();
      hosts[1].up = false;
      hosts[2].up = false;
      await job();
      expect(await get(id)).toMatchObject({
        state: 'unreachable',
        warnings: ['majority_lost'],
        nodes: [
          { state: 'ready', reason: 'no_majority' },
          { state: 'unreachable', reason: 'server_unreachable' },
          { state: 'unreachable', reason: 'server_unreachable' },
          { state: 'ready', reason: null },
        ],
      });

      const offer = await options(id);

      expect(offer).toMatchObject({
        possible: true,
        managers: [
          { nodeId: ids[0], answers: true, candidate: true },
          { nodeId: ids[1], answers: false, candidate: false },
          { nodeId: ids[2], answers: false, candidate: false },
        ],
      });
      await expect(recover(id, ids[0])).rejects.toMatchObject(
        refused('CONTAINER_SWARM_RECOVERY_CONFIRM', { recovery: offer }),
      );
      await expect(recover(id, ids[1], confirmOf(offer, ids[0]))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_RECOVERY_REFUSED', { reason: 'not_possible' }),
      );
      expect(world.recovered).toBe(0);

      world.log.length = 0;
      await recover(id, ids[0], confirmOf(offer, ids[0]));
      expect(await get(id)).toMatchObject({ state: 'recovering', warnings: [] });
      await expect(demote(id, ids[0])).rejects.toMatchObject(refused('CONTAINER_SWARM_RECOVERING'));
      await settle();

      // Not removed from Docker while they are off: they could go on as a swarm of their own.
      expect(world.log).toEqual(expect.arrayContaining(['recover', 'rotate', 'deploy']));
      expect(world.log).not.toContain('rm');
      expect(await get(id)).toMatchObject({
        state: 'degraded',
        warnings: ['managers_rejoining'],
        nodes: [
          { state: 'ready', reason: null, actualRole: 'manager' },
          { state: 'unreachable', reason: 'rejoin_pending' },
          { state: 'unreachable', reason: 'rejoin_pending' },
          { state: 'ready' },
        ],
        stacks: [{ state: 'deployed' }],
      });
      expect(world.published).toContainEqual([
        'addon.action_performed',
        expect.objectContaining({ action: 'recover', resourceType: 'swarm_swarm' }),
        actor.userId,
      ]);
      expect(kinds()).toEqual(expect.arrayContaining(['swarm.recover done', 'swarm.recovered done']));
      expect(world.notices).toContain('swarm_recovered');

      // Docker takes one back by itself; the other one does not notice and has to leave.
      hosts[1].up = true;
      (world.cluster[1] as DockerNode).voter = true;
      hosts[2].up = true;
      world.log.length = 0;
      await settle(90_000);
      expect(world.log.filter((entry) => ['leave', 'rm', 'join'].includes(entry))).toEqual(['leave', 'rm', 'join']);
      expect(await get(id)).toMatchObject({
        state: 'active',
        nodes: ids.map(() => ({ state: 'ready', reason: null })),
      });
    });

    it('gives the other servers time to find the new swarm before they count as lost', async () => {
      const { id, hosts, ids } = await lost(3, 1);

      world.slowWorkers = true;
      world.notices.length = 0;
      world.log.length = 0;
      await choose(id, ids[0]);
      await settle();

      expect(world.log.slice(0, 2)).toEqual(['recover', 'reconnect']);
      // Only those Docker can find again: the one that was started and the worker, not the former managers.
      expect(world.scripts.find((script) => script.includes('grep -cx ready'))?.match(/node\d+x/g)).toEqual([
        hosts[0].docker.nodeId,
        hosts[3].docker.nodeId,
      ]);
      expect((await get(id)).nodes[3]).toMatchObject({ state: 'ready', reason: null });
      expect(world.notices).toEqual(['swarm_recovered']);
    });

    it('works for a vote Decabill does not know: a worker Docker still counts as a manager', async () => {
      const { id, ids } = await running(2, 0);

      await demote(id, ids[1]);
      await settle();
      // It took part in the votes once more, then stopped.
      Object.assign(world.cluster[1] as DockerNode, { voter: true });
      (world.cluster[1] as DockerNode).host.up = false;
      await job();
      expect(await get(id)).toMatchObject({ state: 'unreachable', warnings: ['majority_lost'] });

      (world.cluster[1] as DockerNode).host.up = true;
      jest.spyOn(t.reconciler, 'trigger').mockImplementation(() => undefined);
      Object.assign(world.cluster[1] as DockerNode, { voter: false });
      expect(await options(id)).toMatchObject({ possible: false, reason: 'working' });
    });

    it('gives servers that answered all the time a moment to reach the new leader before they count as down', async () => {
      const { id, hosts } = await running(3, 1);
      const reports = () => world.notices.filter((notice) => notice === 'swarm_node_problem').length;
      const states = async () => (await get(id)).nodes.map((node) => node.state);

      hosts[0].up = false;
      hosts[1].up = false;
      await job();

      const before = reports();

      hosts[0].up = true;
      hosts[1].up = true;
      world.shownDown.add(hosts[2]).add(hosts[3]);
      await job();
      expect(await states()).toEqual(['ready', 'ready', 'ready', 'ready']);

      world.shownDown.delete(hosts[2]);
      await settle(3 * 60_000);
      // One reached it in time, the other is really down.
      expect(await states()).toEqual(['ready', 'ready', 'ready', 'unreachable']);
      expect(reports()).toBe(before + 1);
      expect([...world.openNotices].filter((notice) => notice.endsWith(' swarm_node_problem'))).toHaveLength(1);
    });

    it('closes the report of a lost majority whichever manager answers then, so the next loss is told again', async () => {
      const { id, hosts } = await running(3, 0);
      const open = () => [...world.openNotices].filter((notice) => notice.endsWith(' swarm_unreachable'));

      hosts[0].up = false;
      hosts[1].up = false;
      await job();
      expect(await get(id)).toMatchObject({ state: 'unreachable' });
      expect(open()).toHaveLength(1);

      // The server it was reported for stays away; the others are a majority.
      hosts[1].up = true;
      await job();
      expect(await get(id)).toMatchObject({ state: 'degraded' });
      expect(open()).toEqual([]);

      hosts[1].up = false;
      await job();
      expect(open()).toHaveLength(1);
      expect(world.notices.filter((notice) => notice === 'swarm_unreachable')).toHaveLength(2);
    });

    it('is refused while the swarm works, enough managers answer or none does', async () => {
      const { id, hosts } = await running(3, 0);

      expect(await options(id)).toMatchObject({ possible: false, reason: 'working' });

      for (const host of hosts) host.up = false;

      await job();
      expect(await get(id)).toMatchObject({ state: 'unreachable', warnings: ['no_manager'] });
      expect(await options(id)).toMatchObject({ possible: false, reason: 'no_manager' });

      hosts[0].up = true;
      hosts[1].up = true;
      expect(await options(id)).toMatchObject({ possible: false, reason: 'working' });
    });

    it('goes on with the same server, or with another one while that does not answer', async () => {
      const { id, hosts, ids } = await running(5, 0);

      for (const host of hosts.slice(2)) host.up = false;

      (world.hosts[4] as Host).up = false;
      await job();

      const offer = await options(id);

      // What was read for one manager does not count for another.
      expect(confirmOf(offer, ids[0])).not.toBe(confirmOf(offer, ids[1]));
      await expect(recover(id, ids[1], confirmOf(offer, ids[0]))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_RECOVERY_CONFIRM'),
      );
      await recover(id, ids[0], confirmOf(offer, ids[0]));
      await expect(recover(id, ids[1], confirmOf(offer, ids[1]))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_RECOVERY_REFUSED', { reason: 'recovering' }),
      );
      hosts[0].up = false;
      await settle();
      expect((await get(id)).state).toBe('recovering');
      expect(world.recovered).toBe(0);

      const error = await recover(id, ids[1]).catch((cause) => cause.getResponse());

      await recover(id, ids[1], confirmOf(error.recovery, ids[1]));
      await settle();
      expect(world.recovered).toBe(1);
      expect((await get(id)).nodes.map(({ reason }) => reason)).toEqual([
        'recovery_unfinished',
        null,
        'rejoin_pending',
        'rejoin_pending',
        'rejoin_pending',
      ]);
    });

    it('changes nothing when the managers find each other in the meantime', async () => {
      const { id, hosts, ids } = await running(3, 0);

      hosts[1].up = false;
      hosts[2].up = false;
      await job();
      await choose(id, ids[0]);
      hosts[1].up = true;
      hosts[2].up = true;
      await settle();
      expect(world.recovered).toBe(0);
      expect(kinds()).toContain('swarm.recovered failed');
      expect(await get(id)).toMatchObject({ state: 'active', error: null, nodes: ids.map(() => ({ reason: null })) });
    });

    it('gives up when the chosen manager fails and the others can decide without it', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      hosts[0].up = false;
      hosts[1].up = true;
      hosts[2].up = true;
      await settle();
      await job();
      expect(world.recovered).toBe(0);
      expect(await get(id)).toMatchObject({ state: 'degraded', error: null });
      // It may have started the swarm before it failed: it does not speak for the swarm until the others have it back.
      expect(await reasons(id)).toEqual(['recovery_unfinished', null, null]);
      await demote(id, ids[2]).catch((error) => expect(error).toMatchObject(refused('CONTAINER_SWARM_MAJORITY')));

      hosts[0].up = true;
      await settle(60_000);
      await job();
      expect(await reasons(id)).toEqual([null, null, null]);
    });

    it('does not start a manager that is back but cut off, while the others have a majority', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      hosts[0].cut = true;
      hosts[1].up = true;
      hosts[2].up = true;
      await settle();
      await job();
      expect(world.recovered).toBe(0);
      expect(kinds()).toContain('swarm.recovered failed');
      expect((await get(id)).state).toBe('degraded');
    });

    it('ends after a while when the chosen manager does not answer, and can be confirmed again', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      hosts[0].up = false;
      await settle(5 * 60_000);
      expect((await get(id)).state).toBe('recovering');
      await settle(6 * 60_000);
      expect((await get(id)).state).toBe('unreachable');
      expect(await reasons(id)).toEqual(['recovery_unfinished', 'server_unreachable', 'server_unreachable']);

      hosts[0].up = true;
      await job();
      // Not on its own, even if it should have become the leader meanwhile.
      expect((await get(id)).state).toBe('unreachable');
      await choose(id, ids[0]);
      await settle();
      expect(world.recovered).toBe(1);
      expect((await get(id)).state).toBe('degraded');
    });

    it('goes on while Docker has started the swarm but has no leader yet', async () => {
      const { id, ids } = await lost();

      world.recoveryCodes = [54, 54];
      await choose(id, ids[0]);
      await settle(5_000);
      expect((await get(id)).state).toBe('recovering');
      expect(await reasons(id)).toEqual(['recovering', 'rejoin_pending', 'rejoin_pending']);
      await settle(40_000);
      expect(world.recovered).toBe(1);
      expect(world.log).toContain('rotate');
      expect(await reasons(id)).toEqual([null, 'rejoin_pending', 'rejoin_pending']);
    });

    it('runs nothing on a server that was suspended in between', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      hosts[0].missing = ['suspended'];
      await settle();
      expect(world.recovered).toBe(0);
      expect((await get(id)).state).toBe('unreachable');
    });

    it('marks managers that were leaving as well, and trusts the servers as they are now', async () => {
      const { id, hosts, ids } = await running(3, 0);

      world.demoted = 52;
      await tenant(() => t.service.removeNode(id, ids[1], {}, actor));
      await settle();
      hosts[1].up = false;
      hosts[2].up = false;
      await job();
      await remove(id, ids[1]);
      await settle();
      expect((await get(id)).nodes[1]).toMatchObject({ state: 'leaving' });

      const confirm = confirmOf(await options(id), ids[0]);
      // Requested while the servers are asked.
      const look = jest.spyOn(t.reconciler, 'exclusively').mockImplementationOnce(async (_id, work) => {
        Object.assign(world.nodeRows.get(ids[2]) as object, { state: 'leaving' });

        return await work();
      });

      await recover(id, ids[0], confirm);
      look.mockRestore();
      await settle();
      expect(world.recovered).toBe(1);
      // Not taken off although that was forced before: together they could go on as the old swarm.
      expect(world.log).not.toContain('rm');
      expect((await get(id)).nodes).toMatchObject([
        { state: 'ready', reason: null },
        { state: 'leaving', reason: 'rejoin_pending' },
        { state: 'leaving', reason: 'rejoin_pending' },
      ]);

      // The recovered manager is silent for a moment: the old ones do not take over.
      for (const node of world.cluster) node.voter = node.host !== hosts[0];

      hosts[0].up = false;
      hosts[1].up = true;
      hosts[2].up = true;
      world.log.length = 0;
      await job();
      expect((await get(id)).state).toBe('unreachable');
      expect(world.log).toEqual([]);
    });

    it('does not trust former managers while the recovered one is silent, but they can be chosen', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      await settle();

      for (const node of world.cluster) node.voter = node.host !== hosts[0];

      hosts[0].up = false;
      hosts[1].up = true;
      hosts[2].up = true;
      await job();
      expect((await get(id)).state).toBe('unreachable');
      expect(await reasons(id)).toEqual(['server_unreachable', 'rejoin_pending', 'rejoin_pending']);

      const offer = await options(id);

      expect(offer.managers.map(({ candidate }) => candidate)).toEqual([false, true, true]);
      await choose(id, ids[1]);
      await settle(60_000);
      await job();
      // They run already: nothing is started again.
      expect(world.recovered).toBe(1);
      expect(await reasons(id)).toEqual(['rejoin_pending', null, null]);
    });

    it('takes a former manager off without its help only when it is gone or that is confirmed', async () => {
      const { id, hosts, ids } = await lost();

      await choose(id, ids[0]);
      await settle();
      await expect(remove(id, ids[1])).rejects.toMatchObject(refused('CONTAINER_SWARM_FORMER_MANAGER'));
      await expect(tenant(() => t.service.removeNode(id, ids[1], {}, actor))).rejects.toMatchObject(
        refused('CONTAINER_SWARM_MANAGER_DOWN'),
      );
      expect((await get(id)).nodes[1]).toMatchObject({ state: 'unreachable', reason: 'rejoin_pending' });

      hosts[1].deleted = true;
      await remove(id, ids[1]);
      await settle();
      expect((await get(id)).nodes).toHaveLength(2);

      // Installed anew: confirmed on purpose.
      await remove(id, ids[2], { formerManager: true });
      await settle();
      expect((await get(id)).nodes).toHaveLength(1);
    });
  });
});
