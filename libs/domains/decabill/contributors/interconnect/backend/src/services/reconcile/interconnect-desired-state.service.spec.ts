import { createReconcileWorld, hostState, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { ITEM_ID, summary, network } from '../../testing/interconnect-rows.testing';

describe('InterconnectDesiredStateService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('tells whether a server runs the current policy', async () => {
    const { networks, members, summaries, nm, services } = world;

    expect(await services.desiredState.isApplied(ITEM_ID)).toBe(false);

    await services.reconciler.reconcileItem(ITEM_ID);
    const appliedHash = summaries.upsert.mock.calls.map(([, , patch]) => patch.appliedHash).find(Boolean);

    expect(appliedHash).toMatch(/^[0-9a-f]{64}$/);
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash }));
    nm.applyOwnedChange.mockClear();
    expect(await services.desiredState.isApplied(ITEM_ID)).toBe(true);
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();

    // A changed policy counts only once the server has confirmed it.
    networks.listByIds.mockResolvedValue([network({ defaultPolicy: 'deny' })]);
    expect(await services.desiredState.isApplied(ITEM_ID)).toBe(false);

    members.listByItemId.mockResolvedValue([]);
    expect(await services.desiredState.isApplied(ITEM_ID)).toBe(false);
  });

  it('lets Docker hosts forward mesh traffic and uses exact interfaces for firewalld', async () => {
    const { summaries, nm, services } = world;

    summaries.findByItemId.mockResolvedValue(summary({ firewallBackend: 'firewalld' }));
    nm.detect.mockResolvedValue(hostState({ dockerDetected: true, activeBackend: 'firewalld' }));

    await services.reconciler.reconcileItem(ITEM_ID);

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    expect(plan.files[0].content).toContain('docker-forward');
    expect(plan.addRules).toEqual(expect.arrayContaining([expect.objectContaining({ inInterface: 'dic-0a1b2c3d' })]));
    expect(plan.addRules.some((rule: { inInterface?: string }) => rule.inInterface === 'dic-*')).toBe(false);
  });
});
