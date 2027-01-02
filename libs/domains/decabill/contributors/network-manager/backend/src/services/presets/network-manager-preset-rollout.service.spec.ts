import { ConflictException } from '@nestjs/common';

import { NETWORK_PRESET_PARALLEL_CUSTOMERS } from '../../constants/network-presets.constants';
import { createNetworkHarness, settle } from '../../testing/network-harness.testing';
import { type Row } from '../../testing/network-tables.testing';

/** A provided preset waiting on services of several customers; `finish` ends the change of one server. */
async function waiting(owners: readonly string[]) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create(
    { kind: 'firewall', name: 'Base', rules: [{ action: 'allow', protocol: 'tcp', port: '443' }] },
    { asAdmin: true },
  );
  const add = (owner: string, itemId: string) =>
    harness.store.assignments.push({
      id: itemId,
      itemId,
      subscriptionId: `sub-${itemId}`,
      presetId: preset.id,
      ownerUserId: owner,
      kind: 'firewall',
      state: 'pending',
      rolloutHeld: false,
      busyRounds: 0,
      busyAt: null,
      overrides: {},
    });
  const started: string[] = [];
  const open = new Map<string, (error?: Error) => void>();

  owners.forEach((owner, index) => add(owner, `${owner}${index}`));
  harness.store.presets[0]['rolloutState'] = 'running';
  jest.spyOn(harness.access, 'getTarget').mockResolvedValue({ item: {} } as never);
  jest.spyOn(harness.applyService, 'apply').mockImplementation(async ({ id }) => {
    started.push(id);
    await new Promise<void>((resolve, reject) => open.set(id, (error) => (error ? reject(error) : resolve())));
    Object.assign(harness.store.assignments.find((row) => row['id'] === id) as Row, { state: 'sync' });
  });

  const finish = async (id: string, error?: Error) => {
    open.get(id)?.(error);
    await settle();
  };

  return { harness, preset, started, finish, add, state: () => harness.store.presets[0] };
}

describe('NetworkManagerPresetRolloutService', () => {
  afterEach(() => jest.useRealTimers());

  it('changes one server per customer, and a few customers at the same time', async () => {
    const { harness, preset, started, finish, state } = await waiting(['a', 'a', 'b', 'c', 'd', 'e']);
    const run = harness.rollout.run(preset.id);

    await settle();
    expect(NETWORK_PRESET_PARALLEL_CUSTOMERS).toBe(4);
    expect(started).toEqual(['a0', 'b2', 'c3', 'd4']);

    // e never had a turn, a had one already.
    await finish('b2');
    expect(started.slice(4)).toEqual(['e5']);
    await finish('a0');
    expect(started.slice(5)).toEqual(['a1']);

    for (const id of ['a1', 'c3', 'd4', 'e5']) await finish(id);

    await run;
    expect(state()).toEqual(expect.objectContaining({ rolloutState: 'idle', lease: null }));
  });

  it('a hanging server holds up neither others nor services that are added meanwhile', async () => {
    const { harness, preset, started, finish, add } = await waiting(['a', 'b']);
    const run = harness.rollout.run(preset.id);

    await settle();
    await finish('b1');
    add('c', 'c2');
    await harness.rollout.run(preset.id);
    await settle();
    expect(started).toEqual(['a0', 'b1', 'c2']);
    await finish('c2');
    await finish('a0');
    await run;
  });

  it('puts a customer who starts again behind the others', async () => {
    const { harness, preset, started, finish } = await waiting(['a', 'b', 'c', 'd', 'e', 'f']);
    const run = harness.rollout.run(preset.id);

    await settle();
    await finish('a0', new Error('hangs'));
    expect(harness.store.assignments[0]).toEqual(expect.objectContaining({ state: 'failed', error: 'hangs' }));
    Object.assign(harness.store.assignments[0], { state: 'pending' });
    await finish('b1');
    expect(started).toEqual(['a0', 'b1', 'c2', 'd3', 'e4', 'f5']);
    await finish('c2');
    expect(started[6]).toBe('a0');

    for (const id of ['a0', 'd3', 'e4', 'f5']) await finish(id);

    await run;
  });

  it('a failure stops only the servers of the same customer', async () => {
    const { harness, preset, started, finish } = await waiting(['a', 'a', 'b', 'b']);
    const run = harness.rollout.run(preset.id);

    await settle();
    await finish('a0', new Error('refused'));
    await finish('b2');
    await finish('b3');
    await run;
    expect(started).toEqual(['a0', 'b2', 'b3']);
    expect(harness.store.assignments.map((row) => row['state'])).toEqual(['failed', 'pending', 'sync', 'sync']);
  });

  it('renews the lease while a server takes long, so no other replica starts', async () => {
    jest.useFakeTimers();

    const { harness, preset, finish, state } = await waiting(['a']);
    const run = harness.rollout.run(preset.id);

    await jest.advanceTimersByTimeAsync(20 * 60_000);
    expect(state()['lease'].getTime()).toBeGreaterThan(Date.now());
    await expect(harness.presetsRepository.claimRollout(preset.id)).resolves.toBeNull();
    void finish('a0');
    await jest.advanceTimersByTimeAsync(100);
    await run;
    expect(state()['lease']).toBeNull();
  });

  it('starts nothing more once the lease is lost, and leaves the lease of the other replica alone', async () => {
    const { harness, preset, started, finish, state } = await waiting(['a', 'a']);
    const run = harness.rollout.run(preset.id);

    await settle();

    const other = new Date(Date.now() + 300_000);

    state()['lease'] = other;
    await finish('a0');
    await run;
    expect(started).toEqual(['a0']);
    expect(state()['lease']).toBe(other);
  });

  it('keeps the lease until the last server is done when the preset is stopped or deleted', async () => {
    const { harness, preset, finish, state } = await waiting(['a', 'b']);
    const run = harness.rollout.run(preset.id);

    await settle();
    state()['rolloutState'] = 'idle';
    await finish('a0');
    expect(state()['lease']).not.toBeNull();
    await finish('b1');
    await run;
    expect(state()['lease']).toBeNull();
  });

  it('counts a server as failed when another change keeps running there', async () => {
    const { harness, preset } = await waiting(['a']);
    const row = harness.store.assignments[0];

    jest
      .mocked(harness.applyService.apply)
      .mockRejectedValue(new ConflictException({ message: 'in progress', code: 'NETWORK_CHANGE_RUNNING' }));

    const minuteLater = () => (row['busyAt'] = new Date(Date.now() - 61_000));

    await harness.rollout.run(preset.id);
    // Another run (or replica) right after it does not count as another try.
    await harness.rollout.run(preset.id);
    expect(row['busyRounds']).toBe(1);

    for (let round = 2; round < 15; round += 1) {
      minuteLater();
      await harness.rollout.run(preset.id);
    }

    expect(row).toEqual(expect.objectContaining({ state: 'pending', busyRounds: 14 }));
    expect(harness.store.rollouts[0]['failedAt']).toBeUndefined();
    minuteLater();
    await harness.rollout.run(preset.id);
    expect(row).toEqual(expect.objectContaining({ state: 'failed', busyRounds: 0 }));
    expect(harness.store.rollouts[0]['failedAt']).toEqual(expect.any(Date));
  });
});
