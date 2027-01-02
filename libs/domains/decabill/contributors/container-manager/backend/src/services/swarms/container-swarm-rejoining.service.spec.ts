import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { SwarmRecoveryDto } from '../../dto/container-swarm.dto';
import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { DockerNode, Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmRejoiningService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 20_000) => void (await jest.advanceTimersByTimeAsync(ms));
  const job = async () => {
    await tenant(() => t.reconcileJob.run());
    await settle();
  };
  const get = async (id: string) => await tenant(() => t.queries.get(id, actor));
  const refused = (code: string, more: object = {}) => ({ response: expect.objectContaining({ code, ...more }) });

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const { id } = await tenant(() =>
      t.lifecycle.create(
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
    await tenant(() => t.swarmNodes.updateNode(id, node, { role: 'worker' }, actor));

  describe('recovery', () => {
    const options = async (id: string) => await tenant(() => t.lifecycle.recoveryOptions(id, actor));
    const recover = async (id: string, nodeId: string, confirm?: string | null) =>
      await tenant(() => t.lifecycle.recover(id, { nodeId, confirm: confirm ?? undefined }, actor));
    const confirmOf = (offer: SwarmRecoveryDto, nodeId: string) =>
      offer.managers.find((manager) => manager.nodeId === nodeId)?.confirm;
    /** Chosen as the page does it. */
    const choose = async (id: string, nodeId: string) =>
      await recover(id, nodeId, confirmOf(await options(id), nodeId));
    const reasons = async (id: string) => (await get(id)).nodes.map(({ reason }) => reason);
    const remove = async (id: string, node: string, more: object = {}) =>
      await tenant(() => t.swarmNodes.removeNode(id, node, { force: true, ...more }, actor));

    /** Managers of which only the first answers. */
    async function lost(managers = 3, workers = 0) {
      const swarm = await running(managers, workers);

      for (const host of swarm.hosts.slice(1, managers)) host.up = false;

      await job();

      return swarm;
    }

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
      jest.spyOn(t.schedule, 'trigger').mockImplementation(() => undefined);
      Object.assign(world.cluster[1] as DockerNode, { voter: false });
      expect(await options(id)).toMatchObject({ possible: false, reason: 'working' });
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
      await expect(tenant(() => t.swarmNodes.removeNode(id, ids[1], {}, actor))).rejects.toMatchObject(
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
