import { swarmDetail, swarmNode } from '../testing/container-swarms.testing';

import { askNodeAction, nodeMenu } from './swarm-node-actions.labels';

const ids = (menu: Array<{ id: string }>) => menu.map(({ id }) => id);

describe('actions of a server', () => {
  const swarm = swarmDetail();
  const worker = swarm.nodes[1];

  it('offers role, availability and leaving', () => {
    expect(ids(nodeMenu(worker, swarm))).toEqual(['promote', 'drain', 'leave']);
    expect(ids(nodeMenu({ ...worker, availability: 'drain' }, swarm))).toEqual(['promote', 'activate', 'leave']);
    expect(nodeMenu(worker, { ...swarm, state: 'dissolving' })).toEqual([]);
  });

  it('keeps the last manager while other servers remain', () => {
    const menu = nodeMenu(swarm.nodes[0], swarm);

    expect(menu.filter(({ disabled }) => disabled).map(({ id }) => id)).toEqual(['demote', 'leave']);
    expect(nodeMenu(swarm.nodes[0], { ...swarm, managerCount: 2 }).some(({ disabled }) => disabled)).toBe(false);
  });

  it('keeps managers the others need for their majority', () => {
    const managers = ['a', 'b', 'c'].map((id) => swarmNode({ id }));
    const three = { ...swarm, managerCount: 3, nodeCount: 3, nodes: managers };
    const disabled = (node: (typeof managers)[number], facts: Parameters<typeof nodeMenu>[1]) =>
      nodeMenu(node, facts)
        .filter((entry) => entry.disabled)
        .map(({ id }) => id);

    expect(disabled(managers[0], three)).toEqual([]);
    expect(
      disabled(managers[0], { ...three, nodes: [managers[0], managers[1], { ...managers[2], state: 'unreachable' }] }),
    ).toEqual(['demote', 'leave']);
    expect(
      disabled(managers[0], { ...three, nodes: [managers[0], managers[1], { ...managers[2], role: 'worker' }] }),
    ).toEqual(['demote', 'leave']);
  });

  it('takes a former manager off only after a question of its own', () => {
    const [stays, former] = ['a', 'b'].map((id) => swarmNode({ id, name: id }));

    for (const reason of ['rejoin_pending', 'recovery_unfinished'] as const) {
      const node = { ...former, state: 'unreachable' as const, reason };
      const facts = { ...swarm, managerCount: 2, nodes: [stays, node] };
      const menu = nodeMenu(node, facts);

      expect(ids(menu)).not.toContain('remove');
      expect(menu.find(({ id }) => id === 'removeFormer')?.disabled).toBeFalsy();
      expect(menu.find(({ id }) => id === 'leave')?.title).toContain('joins again on its own');
      expect(askNodeAction(node, 'removeFormer', facts)).toMatchObject({
        danger: true,
        message: expect.stringContaining('second swarm'),
      });
    }
  });

  it('demotes no manager that does not answer, and offers nothing during a recovery', () => {
    const managers = ['a', 'b', 'c'].map((id) => swarmNode({ id }));
    const down = { ...managers[2], state: 'unreachable' as const };
    const menu = nodeMenu(down, { ...swarm, managerCount: 3, nodeCount: 3, nodes: [managers[0], managers[1], down] });

    expect(menu.filter((entry) => entry.disabled).map(({ id }) => id)).toEqual(['demote', 'leave']);
    expect(menu.find(({ id }) => id === 'remove')?.disabled).toBeFalsy();
    expect(nodeMenu(worker, { ...swarm, state: 'recovering' })).toEqual([]);
  });

  it('removes a server without its help only when it is stuck', () => {
    expect(ids(nodeMenu({ ...worker, state: 'unreachable' }, swarm))).toContain('remove');
    expect(ids(nodeMenu({ ...worker, state: 'leaving' }, swarm))).toEqual(['remove']);
    // Only assigned so far: taking it off the list needs no force.
    expect(ids(nodeMenu({ ...worker, state: 'failed', joinedAt: null }, swarm))).not.toContain('remove');
  });

  it('asks before containers move or managers get scarce', () => {
    expect(askNodeAction(worker, 'promote', swarm)).toBeNull();
    expect(askNodeAction(worker, 'demote', swarm)).toBeNull();
    expect(askNodeAction(worker, 'drain', swarm)?.danger).toBe(false);
    expect(askNodeAction(worker, 'leave', swarm)?.message).toContain('web-2');
    expect(askNodeAction(worker, 'remove', swarm)?.danger).toBe(true);
    expect(askNodeAction({ ...worker, joinedAt: null }, 'leave', swarm)).toBeNull();

    const two = { ...swarm, managerCount: 2 };

    expect(askNodeAction(swarm.nodes[0], 'demote', two)?.message).toContain('Only one manager');
    expect(askNodeAction(swarm.nodes[0], 'leave', two)?.message).toContain('Only one manager');
  });
});
