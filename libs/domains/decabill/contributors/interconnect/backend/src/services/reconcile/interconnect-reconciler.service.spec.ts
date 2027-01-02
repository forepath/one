import { createReconcileWorld, hostState, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { NETWORK_ID, ITEM_ID, summary, item, SUB_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectReconcilerService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('reports subnets the server announces but cannot reach', async () => {
    const { subnets, summaries, nm, services } = world;

    subnets.listByNetworkIds.mockResolvedValue([
      { id: 's-1', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.201.0.0/24', metric: 100 },
      { id: 's-2', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.30.0.0/24', metric: 100 },
      { id: 's-3', networkId: NETWORK_ID, memberId: 'm2', cidr: '10.40.0.0/24', metric: 100 },
    ]);
    nm.detect.mockResolvedValue(
      hostState({
        routes: [
          { destination: 'default', device: 'eth0' },
          { destination: '10.30.0.0/24', device: 'enp7s0' },
        ],
      }),
    );

    await services.reconciler.reconcileItem(ITEM_ID);

    const { hostWarnings } = summaries.upsert.mock.calls.map((call) => call[2]).find((patch) => patch.hostWarnings);

    expect(hostWarnings).toEqual([
      expect.objectContaining({
        code: 'INTERCONNECT_SUBNET_UNREACHABLE',
        params: { subnetId: 's-1', cidr: '10.201.0.0/24' },
      }),
    ]);
  });

  it('skips the host change when the desired bundle is unchanged (idempotent)', async () => {
    const { summaries, nm, services } = world;

    await services.reconciler.reconcileItem(ITEM_ID);

    const hash = summaries.upsert.mock.calls.find((call) => call[2].appliedHash)?.[2].appliedHash;
    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    nm.applyOwnedChange.mockClear();
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash: hash }));
    nm.listOwned.mockResolvedValue({
      rules: plan.addRules.map((rule: Record<string, unknown>) => ({
        ref: rule['ref'],
        spec: {
          action: 'allow',
          protocol: rule['protocol'],
          portFrom: rule['port'] ? Number(rule['port']) : null,
          portTo: rule['port'] ? Number(rule['port']) : null,
          source: rule['source'] ?? null,
          family: rule['source'] ? 'ipv4' : 'both',
          comment: '',
          chain: rule['chain'],
          inInterface: rule['inInterface'] ?? null,
          outInterface: rule['outInterface'] ?? null,
          destination: null,
        },
      })),
      entries: [],
    });

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('in_sync');
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();
  });

  it('marks members of a suspended server unreachable without touching the host', async () => {
    const { members, items, nm, services } = world;

    items.findByIdAndSubscriptionId.mockResolvedValue(item({ suspendedAt: new Date() }));

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('unreachable');
    expect(members.transitionStatus).toHaveBeenCalledWith('m1', expect.any(Array), 'unreachable', expect.anything());
    expect(nm.detect).not.toHaveBeenCalled();
  });

  it('waits for the Network Manager (members waiting) and installs its own tooling first', async () => {
    const { members, summaries, nm, guards, host, services } = world;

    guards.readinessOf.mockResolvedValueOnce('pending');
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('waiting');
    expect(nm.applyOwnedChange).not.toHaveBeenCalled();

    summaries.findByItemId.mockResolvedValue(summary({ toolingInstalled: false }));
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('joining');
    expect(host.startTooling).toHaveBeenCalledWith(
      expect.objectContaining({ id: ITEM_ID }),
      'install',
      expect.anything(),
    );
    expect(members.transitionStatus).toHaveBeenCalledWith('m1', expect.any(Array), 'joining', expect.anything());

    // A finished (re)install forces one re-apply of the bundle (an updated apply program).
    const { onDone } = host.startTooling.mock.calls[0][2] as { onDone: (result: unknown) => Promise<void> };

    await onDone({ publicKey: null, wireguardAvailable: true });
    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ toolingInstalled: true, appliedHash: null }),
    );
  });

  it('skips services without Interconnect and servers without memberships or host bundle', async () => {
    const { members, summaries, addons, services } = world;

    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('skipped');

    members.listByItemId.mockResolvedValueOnce([]);
    summaries.findByItemId.mockResolvedValueOnce(summary({ appliedHash: null }));
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('skipped');
  });
});
