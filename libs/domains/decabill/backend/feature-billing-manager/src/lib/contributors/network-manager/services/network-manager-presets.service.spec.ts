import { ConflictException } from '@nestjs/common';

import { createNetworkHarness, settle } from '../utils/__fixtures__/network-harness.fixtures';
import { parseNetworkHostState } from '../utils/network-manager-overview.utils';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
const stranger = { userId: 'user-2', actorUserId: 'user-2' };
const admin = { asAdmin: true, actorUserId: 'admin-1' };
const https = { action: 'allow' as const, protocol: 'tcp' as const, port: '443' };
const smtp = { action: 'allow' as const, protocol: 'tcp' as const, port: '25' };
const both = [
  { subscriptionId: 'sub-1', itemId: 'item-1' },
  { subscriptionId: 'sub-2', itemId: 'item-2' },
];

type Harness = ReturnType<typeof createNetworkHarness>;

const ports = (harness: Harness, itemId: string) =>
  harness.store.rules.filter((row) => row['itemId'] === itemId).map((row) => row['spec'].portFrom);
const states = (harness: Harness) => harness.store.assignments.map((row) => row['state']);

async function rolledOut(actor: { userId?: string; asAdmin?: boolean } = customer) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, actor);

  await harness.presets.assign(preset.id, both, customer);
  await harness.rollout.run(preset.id);
  harness.applied.length = 0;

  return { harness, preset };
}

describe('NetworkManagerPresetsService', () => {
  it('prepares presets without a service, only for customers who can get the add-on', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: ' Web  server ', rules: [https] }, customer);

    expect(preset).toEqual(
      expect.objectContaining({ name: 'Web server', provided: false, readOnly: false, version: 1, assignments: [] }),
    );
    expect(preset.rules).toEqual([expect.objectContaining({ port: '443', enabled: true })]);

    harness.offering.assertAvailable.mockRejectedValueOnce(new Error('not offered'));
    await expect(harness.presets.create({ kind: 'ips', name: 'X' }, customer)).rejects.toThrow('not offered');
  });

  it('hides presets of other customers and keeps provided ones read-only', async () => {
    const harness = createNetworkHarness();
    const own = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const provided = await harness.presets.create({ kind: 'firewall', name: 'Base', rules: [smtp] }, admin);

    await expect(harness.presets.get(own.id, stranger)).rejects.toThrow('not found');
    await expect(harness.presets.update(own.id, { version: 1, name: 'x' }, stranger)).rejects.toThrow('not found');
    await expect(harness.presets.remove(own.id, stranger)).rejects.toThrow('not found');
    expect((await harness.presets.list('firewall', stranger)).map(({ id }) => id)).toEqual([provided.id]);
    await expect(harness.presets.get(provided.id, stranger)).resolves.toEqual(
      expect.objectContaining({ provided: true, readOnly: true }),
    );
    await expect(harness.presets.update(provided.id, { version: 1, name: 'x' }, stranger)).rejects.toThrow(
      'cannot be changed',
    );
    await expect(harness.presets.remove(provided.id, stranger)).rejects.toThrow('cannot be changed');
    expect(await harness.presets.list('firewall', admin)).toHaveLength(2);
  });

  it('shows customers only their own services of a provided preset', async () => {
    const { harness, preset } = await rolledOut(admin);

    await harness.presets.assign(preset.id, [{ subscriptionId: 'sub-3', itemId: 'item-3' }], stranger);
    expect((await harness.presets.get(preset.id, stranger)).assignments.map(({ itemId }) => itemId)).toEqual([
      'item-3',
    ]);
    expect((await harness.presets.get(preset.id, customer)).assignmentCounts.sync).toBe(2);
    expect((await harness.presets.get(preset.id, admin)).assignments).toHaveLength(3);
  });

  it('never assigns to services of others, and changes nothing when one is not allowed', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const foreign = { subscriptionId: 'sub-3', itemId: 'item-3' };

    await expect(harness.presets.assign(preset.id, [both[0], foreign], customer)).rejects.toThrow('not found');
    await expect(harness.presets.assign(preset.id, [both[0], foreign], admin)).rejects.toThrow('another customer');
    await expect(harness.presets.assignToService('sub-3', 'item-3', preset.id, admin)).rejects.toThrow(
      'another customer',
    );
    expect(harness.store.assignments).toEqual([]);
  });

  it('rolls out one server after another in the background', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, customer);

    await expect(harness.presets.assign(preset.id, both, customer)).resolves.toEqual({ assigned: 2, skipped: 0 });
    expect(harness.applied).toHaveLength(0);
    expect(harness.trigger).toHaveBeenCalledWith(preset.id);
    await harness.rollout.run(preset.id);

    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1', 'item-2']);
    expect(ports(harness, 'item-1')).toEqual([443, 25]);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('idle');
    await expect(harness.presets.assign(preset.id, both, customer)).resolves.toEqual({ assigned: 0, skipped: 2 });
  });

  it('a changed preset reaches servers without overrides by itself; the others wait and keep their overrides', async () => {
    const { harness, preset } = await rolledOut();
    const [first] = harness.store.assignments;
    const [webRule, mailRule] = preset.rules ?? [];

    await harness.presets.setOverrides('sub-1', 'item-1', first['id'], { [mailRule.id]: false }, customer);
    expect(ports(harness, 'item-1')).toEqual([443]);
    expect(states(harness)).toEqual(['sync', 'sync']);

    await harness.presets.update(
      preset.id,
      {
        version: 1,
        rules: [
          { ...https, id: webRule.id },
          { ...smtp, id: mailRule.id },
          { ...https, port: '8443' },
        ],
      },
      customer,
    );
    expect(states(harness)).toEqual(['update_available', 'pending']);
    harness.applied.length = 0;
    await harness.rollout.run(preset.id);
    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-2']);
    expect(ports(harness, 'item-2')).toEqual([443, 25, 8443]);
    expect(ports(harness, 'item-1')).toEqual([443]);

    // Overrides work on the version the server has, without pulling the update.
    await harness.presets.setOverrides(
      'sub-1',
      'item-1',
      first['id'],
      { [webRule.id]: false, [mailRule.id]: false },
      customer,
    );
    expect(ports(harness, 'item-1')).toEqual([]);
    expect(states(harness)[0]).toBe('update_available');
    await harness.presets.setOverrides('sub-1', 'item-1', first['id'], { [mailRule.id]: false }, customer);

    const updated = await harness.presets.updateService('sub-1', 'item-1', first['id'], customer);

    expect(updated).toEqual(
      expect.objectContaining({ state: 'sync', overrides: { [mailRule.id]: false }, appliedVersion: 2 }),
    );
    expect(ports(harness, 'item-1')).toEqual([443, 8443]);
  });

  it('a new name or an unchanged content rolls out nothing', async () => {
    const { harness, preset } = await rolledOut();
    const rules = (preset.rules ?? []).map((rule, index) => ({ ...[https, smtp][index], id: rule.id }));

    harness.trigger.mockClear();

    const renamed = await harness.presets.update(preset.id, { version: 1, name: 'Shop', rules }, customer);

    expect(renamed).toEqual(expect.objectContaining({ name: 'Shop', version: 1 }));
    expect(harness.trigger).not.toHaveBeenCalled();
    expect(states(harness)).toEqual(['sync', 'sync']);
  });

  it('refuses a change based on an old version', async () => {
    const { harness, preset } = await rolledOut();

    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    await expect(harness.presets.update(preset.id, { version: 1, rules: [smtp] }, customer)).rejects.toThrow(
      'meanwhile',
    );
  });

  it('stops at the first failure and goes on when it is resumed', async () => {
    const { harness, preset } = await rolledOut();

    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'ufw refused' });
    await harness.rollout.run(preset.id);

    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1']);
    expect(states(harness)).toEqual(['failed', 'pending']);
    expect(harness.store.assignments[0]['error']).toBe('ufw refused');
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
    expect(harness.notices).toContainEqual(
      expect.objectContaining({ code: 'network_manager.preset_failed', itemId: 'item-1' }),
    );
    // The job leaves it alone.
    await harness.rollout.resumeTenant();
    await harness.rollout.run(preset.id);
    expect(harness.applied).toHaveLength(1);

    await harness.presets.resumeRollout(preset.id, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.notices).toContainEqual(expect.objectContaining({ resolved: 'network_manager.preset_failed' }));
  });

  describe('a provided preset that fails for one customer', () => {
    const foreign = { subscriptionId: 'sub-3', itemId: 'item-3' };

    async function halted() {
      const { harness, preset } = await rolledOut(admin);

      await harness.presets.assign(preset.id, [foreign], stranger);
      await harness.rollout.run(preset.id);
      await harness.presets.update(preset.id, { version: 1, rules: [https] }, admin);
      harness.applied.length = 0;
      harness.outcomes.push({ outcome: 'failed', error: 'ufw refused' });
      await harness.rollout.run(preset.id);

      return { harness, preset };
    }

    const cooledDown = (harness: Harness) =>
      harness.store.rollouts.forEach((row) => (row['failedAt'] = new Date(Date.now() - 16 * 60_000)));

    it('stops for this customer only', async () => {
      const { harness, preset } = await halted();

      expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1', 'item-3']);
      expect(states(harness)).toEqual(['failed', 'pending', 'sync']);
      expect(harness.store.presets[0]['rolloutState']).toBe('idle');
      await harness.rollout.resumeTenant();
      expect(harness.applied).toHaveLength(2);
      expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
      expect((await harness.presets.get(preset.id, admin)).rolloutState).toBe('halted');
    });

    it('is not visible to other customers, who cannot resume it either', async () => {
      const { harness, preset } = await halted();
      const seen = {
        rolloutState: 'idle',
        assignmentCounts: { pending: 0, sync: 1, update_available: 0, failed: 0 },
      };

      expect(await harness.presets.get(preset.id, stranger)).toEqual(expect.objectContaining(seen));
      expect(await harness.presets.list('firewall', stranger)).toEqual([expect.objectContaining(seen)]);
      harness.trigger.mockClear();
      await harness.presets.resumeRollout(preset.id, stranger);
      expect(harness.trigger).not.toHaveBeenCalled();
      expect(states(harness)).toEqual(['failed', 'pending', 'sync']);

      // Nor does a customer see that the rollout runs for someone else.
      cooledDown(harness);
      await harness.presets.resumeRollout(preset.id, customer);
      expect(harness.store.presets[0]['rolloutState']).toBe('running');
      expect((await harness.presets.get(preset.id, stranger)).rolloutState).toBe('idle');
    });

    it('customers resume their own part, admins every part', async () => {
      const { harness, preset } = await halted();

      Object.assign(harness.store.assignments[2], { state: 'failed' });
      cooledDown(harness);
      await harness.presets.resumeRollout(preset.id, customer);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync', 'sync', 'failed']);

      Object.assign(harness.store.assignments[0], { state: 'failed' });
      await harness.presets.resumeRollout(preset.id, admin);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync', 'sync', 'sync']);
    });

    it('needs write access to the service', async () => {
      const { harness, preset } = await halted();

      harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'] = 'read';
      await expect(harness.presets.resumeRollout(preset.id, customer)).rejects.toThrow('not available');
      expect(states(harness)).toEqual(['failed', 'pending', 'sync']);
    });

    it('stays stopped when the failed service is detached, until it is resumed', async () => {
      const { harness, preset } = await halted();

      await harness.presets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['pending', 'sync']);
      expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
      cooledDown(harness);
      await harness.presets.resumeRollout(preset.id, customer);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync', 'sync']);
    });

    it('lets the customer queue a server again only some time after the failure, admins at any time', async () => {
      const { harness, preset } = await halted();
      const cooldown = { response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }) };

      harness.trigger.mockClear();
      await expect(harness.presets.resumeRollout(preset.id, customer)).rejects.toMatchObject(cooldown);
      // Detaching and assigning again is no way around it.
      await harness.presets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
      await expect(harness.presets.assign(preset.id, [both[0]], customer)).rejects.toMatchObject(cooldown);
      expect(states(harness)).toEqual(['pending', 'sync']);
      expect(harness.trigger).not.toHaveBeenCalled();

      await harness.presets.resumeRollout(preset.id, admin);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync', 'sync']);
      // The success ends the pause.
      await expect(harness.presets.assign(preset.id, [both[0]], customer)).resolves.toEqual({
        assigned: 1,
        skipped: 0,
      });
    });
  });

  it('leaves suspended services pending and goes on with the next one', async () => {
    const { harness, preset } = await rolledOut();

    harness.items[0]['suspendedAt'] = new Date();
    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['pending', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('running');

    harness.items[0]['suspendedAt'] = null;
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('idle');
  });

  it('customers cannot change a read-only service through their preset', async () => {
    const { harness, preset } = await rolledOut();

    harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'] = 'read';
    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    expect(states(harness)).toEqual(['update_available', 'update_available']);

    const id = harness.store.assignments[0]['id'];

    await expect(harness.presets.updateService('sub-1', 'item-1', id, customer)).rejects.toThrow('not available');
    await expect(harness.presets.setOverrides('sub-1', 'item-1', id, {}, customer)).rejects.toThrow('not available');
    await expect(harness.presets.detach('sub-1', 'item-1', id, customer)).rejects.toThrow('not available');
    await expect(harness.presets.updateService('sub-1', 'item-1', id, admin)).resolves.toEqual(
      expect.objectContaining({ state: 'sync' }),
    );
  });

  it('never blocks a protected port and reports rules without effect', async () => {
    const harness = createNetworkHarness();

    await harness.network.createRule('sub-1', 'item-1', https, customer);

    const preset = await harness.presets.create(
      {
        kind: 'firewall',
        name: 'Strict',
        rules: [{ action: 'deny', protocol: 'tcp', port: '22' }, https, { ...smtp, inInterface: 'eth9' }],
      },
      customer,
    );
    const assigned = await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);

    expect(assigned.state).toBe('sync');
    expect(assigned.issues.map(({ code }) => code)).toEqual(['protected_port', 'duplicate', 'interface_missing']);
    expect(ports(harness, 'item-1')).toEqual([443]);

    // The own rule goes: the preset needs it, so it takes the rule over and the port stays open.
    const ownRule = harness.store.rules[0];

    harness.applied.length = 0;
    await harness.network.deleteRule('sub-1', 'item-1', ownRule['id'], customer);
    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules[0]['presetAssignmentId']).toBe(assigned.id);
    expect(harness.store.assignments[0]['issues'].map(({ code }: { code: string }) => code)).toEqual([
      'protected_port',
      'interface_missing',
    ]);
    await expect(harness.network.deleteRule('sub-1', 'item-1', ownRule['id'], customer)).rejects.toThrow('preset');
  });

  it('hands a shared rule over to the other preset', async () => {
    const { harness, preset } = await rolledOut();
    const other = await harness.presets.create({ kind: 'firewall', name: 'Other', rules: [smtp] }, customer);
    const second = await harness.presets.assignToService('sub-1', 'item-1', other.id, customer);

    expect(second.issues).toEqual([expect.objectContaining({ code: 'duplicate' })]);
    await harness.presets.update(preset.id, { version: 1, rules: [{ ...https, id: preset.rules?.[0].id }] }, customer);
    await harness.rollout.run(preset.id);

    const mail = harness.store.rules.find((row) => row['itemId'] === 'item-1' && row['spec'].portFrom === 25);

    expect(mail?.['presetAssignmentId']).toBe(second.id);
  });

  it('a failed assignment from the service leaves nothing behind', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);

    harness.outcomes.push({ outcome: 'rollback_pending' });
    await expect(harness.presets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
      'rolled back',
    );
    expect(harness.store.assignments).toEqual([]);
    expect(harness.store.rules).toEqual([]);
  });

  describe('assigning from the service', () => {
    const start = async (actor: { userId?: string; asAdmin?: boolean } = customer) => {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, actor);

      return { harness, preset };
    };
    const duringChange = (harness: Harness, work: () => Promise<unknown>) => {
      const apply = harness.host.applyWithConfirmation.getMockImplementation();

      harness.host.applyWithConfirmation.mockImplementationOnce(async (item, change) => {
        await work();

        return await (apply as NonNullable<typeof apply>)(item, change);
      });
    };

    it('is not taken by a rollout that runs already', async () => {
      const { harness, preset } = await start();

      harness.store.presets[0]['rolloutState'] = 'running';
      duringChange(harness, () => harness.rollout.run(preset.id));
      await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
      expect(harness.applied).toHaveLength(1);
      expect(harness.store.assignments).toEqual([expect.objectContaining({ state: 'sync', rolloutHeld: false })]);
    });

    it('changes nothing when the preset was removed while the change waited', async () => {
      const { harness, preset } = await start();

      harness.host.detect.mockImplementationOnce(async () => {
        harness.store.assignments.length = 0;

        return parseNetworkHostState(harness.hostState.detect);
      });
      await expect(harness.presets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
        'not found',
      );
      expect(harness.applied).toEqual([]);
      expect(harness.store.rules).toEqual([]);
    });

    it('records the rules as own ones when the assignment goes during the change', async () => {
      const { harness, preset } = await start();

      duringChange(harness, async () => (harness.store.assignments.length = 0));
      await expect(harness.presets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
        'not found',
      );
      expect(harness.applied).toHaveLength(1);
      expect(harness.store.rules).toEqual([expect.objectContaining({ presetAssignmentId: null, presetRuleId: null })]);
    });

    it('waits after a failure of a provided preset as well', async () => {
      const { harness, preset } = await start(admin);

      harness.store.rollouts.push({ presetId: preset.id, ownerUserId: 'user-1', failedAt: new Date() });
      await expect(harness.presets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }),
      });
      expect(harness.store.assignments).toEqual([]);
    });
  });

  it('refuses detaching while a change runs, here or on another API replica', async () => {
    const { harness } = await rolledOut();
    const detach = () => harness.presets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    const running = { response: expect.objectContaining({ code: 'NETWORK_CHANGE_RUNNING' }) };

    harness.host.tryBeginChange.mockReturnValueOnce(false);
    await expect(detach()).rejects.toMatchObject(running);
    harness.changes.findRecentByItemId.mockResolvedValueOnce([{ status: 'pending', createdAt: new Date() }]);
    await expect(detach()).rejects.toMatchObject(running);
    expect(harness.store.assignments).toHaveLength(2);

    // A change whose process is gone does not block for good.
    harness.changes.findRecentByItemId.mockResolvedValueOnce([
      { status: 'pending', createdAt: new Date(Date.now() - 6 * 60_000) },
    ]);
    await detach();
    expect(harness.store.assignments).toHaveLength(1);
  });

  it('detaching keeps the rules as own rules; only then the preset can be deleted', async () => {
    const { harness, preset } = await rolledOut();

    await expect(harness.presets.remove(preset.id, customer)).rejects.toThrow('used by services');

    for (const [index, assignment] of [...harness.store.assignments].entries()) {
      await harness.presets.detach(both[index].subscriptionId, both[index].itemId, assignment['id'], customer);
    }

    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules.every((row) => row['presetAssignmentId'] === null)).toBe(true);
    expect(ports(harness, 'item-1')).toEqual([443, 25]);
    await harness.presets.remove(preset.id, customer);
    expect(harness.store.presets).toEqual([]);
  });

  it('keeps rules of Interconnect untouched', async () => {
    const harness = createNetworkHarness();

    await harness.network.applyOwnedChange(
      'sub-1',
      'item-1',
      { module: 'interconnect', ref: 'link-1' },
      {
        kind: 'interconnect.link',
        addRules: [https],
      },
    );

    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const { id, issues } = await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);

    expect(issues).toEqual([]);
    harness.applied.length = 0;
    await harness.presets.setOverrides('sub-1', 'item-1', id, { [preset.rules?.[0].id ?? '']: false }, customer);
    // The host rule is still needed by Interconnect.
    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules).toEqual([expect.objectContaining({ ownerModule: 'interconnect' })]);
  });

  it('shows the preset of a rule in the firewall', async () => {
    const { harness, preset } = await rolledOut();
    const overview = await harness.network.getOverview('sub-1', 'item-1', customer);

    expect(overview.firewall.rules.filter((rule) => rule.managed).map((rule) => rule.preset?.name)).toEqual([
      'Web',
      'Web',
    ]);

    const presets = await harness.presets.servicePresets('sub-1', 'item-1', customer);

    expect(presets.assigned).toEqual([expect.objectContaining({ presetId: preset.id, serviceName: 'Shop' })]);
    expect(presets.available).toEqual([]);
  });
});

describe('IDS / IPS presets', () => {
  const ips = { mode: 'block' as const, protections: [{ key: 'nginx-auth' as const, enabled: true }] };

  it('switches IDS / IPS on, reports missing servers, and is the only one per service', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);
    const other = await harness.presets.create({ kind: 'ips', name: 'Other' }, customer);

    await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
    expect(harness.applied).toHaveLength(0);
    await harness.rollout.run(preset.id);

    expect(harness.store.ips[0]['status']).toBe('active');
    expect(harness.store.assignments[0]).toEqual(
      expect.objectContaining({ state: 'sync', issues: [{ ref: 'nginx-auth', code: 'service_missing' }] }),
    );
    await expect(harness.presets.assignToService('sub-1', 'item-1', other.id, customer)).rejects.toThrow('already');

    expect((await harness.network.getOverview('sub-1', 'item-1', customer)).ips).toEqual({
      status: 'active',
      mode: 'block',
    });

    const state = await harness.ips.getState('sub-1', 'item-1', customer);

    expect(state).toEqual(
      expect.objectContaining({ mode: 'block', preset: expect.objectContaining({ name: 'Block' }) }),
    );
    await expect(harness.ips.updateSettings('sub-1', 'item-1', { mode: 'detect' }, customer)).rejects.toThrow('preset');
    await expect(
      harness.ips.updateSettings('sub-1', 'item-1', { allowlist: ['192.0.2.0/24'] }, customer),
    ).resolves.toEqual(expect.objectContaining({ status: 'applied' }));
  });

  it('keeps the settings after detaching; switching off detaches as well', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);

    await harness.presets.assign(preset.id, both, customer);
    await harness.rollout.run(preset.id);
    await harness.presets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    expect(harness.store.ips[0]['config'].mode).toBe('block');

    await harness.ips.disable('sub-2', 'item-2', customer);
    await settle();
    expect(harness.store.assignments).toEqual([]);
    expect(harness.store.ips[1]['status']).toBe('off');
  });

  it('a failed provided preset cannot be queued again at once from the service either', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);
    const cooldown = { response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }) };

    await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'not valid' });
    await harness.rollout.run(preset.id);

    const id = harness.store.assignments[0]['id'];

    await expect(harness.presets.updateService('sub-1', 'item-1', id, customer)).rejects.toMatchObject(cooldown);
    await expect(harness.presets.assignToService('sub-2', 'item-2', preset.id, customer)).rejects.toMatchObject(
      cooldown,
    );
    await expect(harness.presets.assignToService('sub-3', 'item-3', preset.id, stranger)).resolves.toBeDefined();
  });

  it('a failed installation stops the rollout', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);

    await harness.presets.assign(preset.id, both, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'not valid' });
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['failed', 'pending']);
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
  });

  describe('while another process sets IDS / IPS up', () => {
    async function installing() {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);

      await harness.ips.enable('sub-1', 'item-1', {}, customer);
      await settle();
      Object.assign(harness.store.ips[0], { status: 'installing', runId: 'other', heartbeatAt: new Date() });
      await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
      harness.scripts.length = 0;

      return { harness, preset };
    }

    it('waits without a failure, and takes a run over that lost its process', async () => {
      const { harness, preset } = await installing();

      for (let round = 0; round < 20; round += 1) await harness.rollout.run(preset.id);

      expect(harness.store.assignments[0]).toEqual(expect.objectContaining({ state: 'pending', rolloutHeld: false }));
      expect(harness.store.rollouts[0]['failedAt']).toBeUndefined();
      expect(harness.scripts).toEqual([]);

      harness.store.ips[0]['heartbeatAt'] = new Date(Date.now() - 6 * 60_000);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync']);
    });

    it('refuses detaching', async () => {
      const { harness } = await installing();

      await expect(
        harness.presets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer),
      ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'NETWORK_IPS_BUSY' }) });
      expect(harness.store.assignments).toHaveLength(1);
    });
  });

  it('installs nothing when the preset is removed just before', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);
    const begin = harness.ipsRepository.beginRun.getMockImplementation() as typeof harness.ipsRepository.beginRun;

    await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
    harness.ipsRepository.beginRun.mockImplementationOnce(async (...args) => {
      harness.store.assignments.length = 0;

      return await begin(...args);
    });
    await harness.rollout.run(preset.id);
    expect(harness.scripts).toEqual([]);
    expect(harness.store.ips[0]).toEqual(expect.objectContaining({ status: 'off', runId: null }));
  });

  it('tries again when another change runs at the end of the installation', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);
    const busy = new ConflictException({ message: 'in progress', code: 'NETWORK_CHANGE_RUNNING' });

    jest.useFakeTimers();
    await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);

    const change = jest.spyOn(harness.network, 'change').mockRejectedValue(busy);
    const run = harness.rollout.run(preset.id);

    await jest.advanceTimersByTimeAsync(3 * 60_000);
    await run;
    jest.useRealTimers();
    expect(harness.store.assignments[0]).toEqual(expect.objectContaining({ state: 'pending', busyRounds: 1 }));
    expect(harness.store.rollouts[0]['failedAt']).toBeUndefined();
    expect(harness.notices).toEqual([]);

    change.mockRestore();
    harness.store.assignments[0]['busyAt'] = new Date(Date.now() - 61_000);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync']);
  });

  it('gives an installation less time in the rollout of a provided preset', async () => {
    const timeout = async (actor: { userId?: string; asAdmin?: boolean }) => {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, actor);

      await harness.presets.assignToService('sub-1', 'item-1', preset.id, customer);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync']);

      const options = harness.host.run.mock.calls.map((call) => (call as unknown[])[2] as { timeoutMs: number });

      return Math.max(...options.map(({ timeoutMs }) => timeoutMs));
    };

    await expect(timeout(admin)).resolves.toBe(15 * 60_000);
    await expect(timeout(customer)).resolves.toBe(40 * 60_000);
  });
});
