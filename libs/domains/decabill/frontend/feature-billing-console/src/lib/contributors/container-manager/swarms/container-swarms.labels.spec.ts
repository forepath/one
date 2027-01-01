import '@angular/localize/init';

import { affectedVolumeText, uncheckedText, volumePinText, volumeState } from './container-swarm-volumes.labels';
import {
  changeSubject,
  containersErrorMessage,
  hintText,
  isBusy,
  nodeState,
  serverName,
  serviceState,
  stackState,
  warningText,
} from './container-swarms.labels';
import { SWARM_SERVICE, swarmDetail, swarmNode, swarmVolume } from './container-swarms.test-fixtures';
import type { SwarmChange } from './container-swarms.types';
import { askNodeAction, nodeMenu } from './swarm-node-actions';

const ids = (menu: Array<{ id: string }>) => menu.map(({ id }) => id);

describe('swarm labels', () => {
  it('names servers by the best known name', () => {
    expect(serverName({ name: 'a', hostname: 'b', subscriptionNumber: 'c' })).toBe('a');
    expect(serverName({ name: null, hostname: 'b', subscriptionNumber: 'c' })).toBe('b');
    expect(serverName({ name: null, hostname: null, subscriptionNumber: null })).toBe('-');
  });

  it('adds the reason to the state of a server', () => {
    expect(nodeState({ state: 'ready', reason: null }).label).toBe('Ready');
    expect(nodeState({ state: 'waiting', reason: 'containers_missing' }).label).toBe(
      'Waiting (The Containers add-on is missing)',
    );
  });

  it('shows a stack whose services gave up as a problem, with what helps', () => {
    expect(stackState({ state: 'deployed', stoppedServices: [] }).tone).toBe('success');
    expect(stackState({ state: 'deployed', stoppedServices: ['shop_db'] })).toMatchObject({
      tone: 'danger',
      label: expect.stringContaining('shop_db failed as often'),
    });
    expect(stackState({ state: 'deploying', stoppedServices: ['shop_db'] }).tone).toBe('primary');
  });

  it('derives the state of a service', () => {
    expect(serviceState(SWARM_SERVICE).tone).toBe('success');
    expect(serviceState({ ...SWARM_SERVICE, running: 1 }).tone).toBe('warning');
    expect(serviceState({ ...SWARM_SERVICE, running: 0 }).tone).toBe('danger');
    expect(serviceState({ ...SWARM_SERVICE, replicas: 0, running: 0 }).tone).toBe('neutral');
    expect(serviceState({ ...SWARM_SERVICE, mode: 'job', running: 0 }).label).toBe('One-time job');
  });

  it('looks again soon only while something is going on', () => {
    expect(isBusy(swarmDetail())).toBe(false);
    expect(isBusy(swarmDetail({ state: 'starting' }))).toBe(true);
    expect(isBusy(swarmDetail({ nodes: [swarmNode({ state: 'joining' })] }))).toBe(true);
    expect(isBusy({ state: 'planned' })).toBe(false);
    expect(isBusy({ state: 'recovering' })).toBe(true);
    // Made a worker, but Docker still counts it as a manager.
    expect(isBusy(swarmDetail({ nodes: [swarmNode({ role: 'worker' })] }))).toBe(true);
  });

  it('writes warnings, hints and history subjects', () => {
    expect(warningText('single_manager', { recommendedManagers: 3 })).toContain('3 managers');
    expect(warningText('managers_rejoining', { recommendedManagers: 3 })).toContain('was recovered and works');
    expect(hintText({ code: 'stop_first', service: 'db', value: '' })).toContain('db: the old container stops');
    expect(hintText({ code: 'short_grace', service: 'db', value: '10s' })).toContain('10s');
    expect(hintText({ code: 'unlocked_volume', service: 'db', value: 'data' })).toContain('driver of data');
    expect(changeSubject({ details: { node: 'web-1', name: 'x' } } as unknown as SwarmChange)).toBe('web-1');
    expect(changeSubject({ details: {} } as SwarmChange)).toBe('');
    expect(changeSubject({ details: { volume: 'db', node: 'web-1' } } as unknown as SwarmChange)).toBe('db (web-1)');
  });

  it('says where a volume is, why, and what it waits for', () => {
    expect(volumePinText(swarmVolume())).toBe('db: shop_db only runs on web-1, its data is there.');
    expect(volumePinText(swarmVolume({ placedAt: null }))).toContain('will be there');
    expect(volumePinText(swarmVolume({ serverName: null, placedAt: null }))).toContain('gets a server');
    expect(volumePinText(swarmVolume({ perServer: true }))).toContain('separate data on every server');
    expect(uncheckedText(swarmVolume())).toBeNull();
    expect(uncheckedText(swarmVolume({ unchecked: [{ itemId: 'item-2', serverName: 'web-2' }] }))).toContain('web-2');
    expect(volumeState({ state: 'waiting', reason: 'deleting' }).label).toBe('The data is being deleted');
    expect(volumeState({ state: 'waiting', reason: 'server_down' }).label).toBe(
      'Waits for its server (The server with the data does not answer)',
    );
    expect(affectedVolumeText({ ...swarmVolume(), services: [] })).toBe('db: not used (web-1)');
  });

  it('shows known errors localized and others as the API wrote them', () => {
    expect(containersErrorMessage({ error: { code: 'CONTAINER_SWARM_NOT_RUNNING', message: 'x' } })).toBe(
      'No manager of the swarm answers.',
    );
    expect(containersErrorMessage({ error: { code: 'CONTAINER_COMPOSE_TOO_COMPLEX', message: 'x' } })).toContain(
      'too complex',
    );
    expect(containersErrorMessage({ error: { code: 'CONTAINER_SWARM_VOLUME_REPLICAS', message: 'x' } })).toContain(
      'only run once',
    );
    expect(containersErrorMessage({ error: { message: ['name is too long', 'y'] } })).toBe('name is too long');
    expect(containersErrorMessage(null)).toContain('failed');
  });
});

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
