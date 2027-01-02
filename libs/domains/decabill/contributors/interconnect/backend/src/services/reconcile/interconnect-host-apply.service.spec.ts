import { ConflictException } from '@nestjs/common';

import { createReconcileWorld, LINK_ID, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { ITEM_ID, SUB_ID, USER_ID, NETWORK_ID, summary } from '../../testing/interconnect-rows.testing';

describe('InterconnectHostApplyService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('applies the host bundle through the Network Manager pipeline and marks members active', async () => {
    const { members, changes, summaries, nm, events, services } = world;

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('applied');

    const [target, owner, plan] = nm.applyOwnedChange.mock.calls[0];

    expect(target).toEqual({ subscriptionId: SUB_ID, itemId: ITEM_ID });
    expect(owner).toEqual({ module: 'interconnect', ref: 'host' });
    expect(plan.apply).toBe('/usr/local/sbin/decabill-interconnect-apply');
    expect(plan.rollback).toBe(plan.apply);
    expect(plan.sensitive).toBe(false);
    expect(plan.files.map((file: { path: string }) => file.path)).toEqual([
      '/etc/decabill/interconnect/interconnect.conf',
      '/etc/decabill/interconnect/policy.nft',
      '/etc/decabill/interconnect/frr/frr.conf',
    ]);
    // Opening of the WireGuard port from the peer, mesh input on dic-*.
    expect(plan.addRules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ref: LINK_ID, protocol: 'udp', port: '51820', source: '203.0.113.20/32' }),
        expect.objectContaining({ ref: 'host', inInterface: 'dic-*' }),
      ]),
    );
    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ appliedHash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    );
    expect(members.transitionStatus).toHaveBeenCalledWith(
      'm1',
      expect.arrayContaining(['waiting', 'joining']),
      'active',
      expect.anything(),
    );
    expect(events.memberJoined).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ memberId: 'm1', networkId: NETWORK_ID }),
    );
    expect(changes.transitionStatus).toHaveBeenCalledWith('change-1', ['pending'], 'applied', { nmChangeId: 'nm-1' });
  });

  it('retries busy servers later and marks failed joins (event, sync failed)', async () => {
    const { members, changes, nm, events, services } = world;

    nm.applyOwnedChange.mockRejectedValueOnce(
      new ConflictException('Another network change is in progress for this service'),
    );
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('busy');
    expect(events.memberFailed).not.toHaveBeenCalled();

    nm.applyOwnedChange.mockRejectedValueOnce(new ConflictException('The change could not be applied on the server'));
    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('failed');
    expect(members.transitionStatus).toHaveBeenCalledWith(
      'm1',
      ['waiting', 'joining'],
      'failed',
      expect.objectContaining({ syncStatus: 'failed' }),
    );
    expect(events.memberFailed).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ memberId: 'm1' }));
    expect(changes.transitionStatus).toHaveBeenCalledWith(
      'change-1',
      ['pending'],
      'failed',
      expect.objectContaining({ nmChangeId: null }),
    );
  });

  it('cleans the host once the server left every network (empty bundle, hash cleared)', async () => {
    const { members, links, summaries, nm, services } = world;

    members.listByItemId.mockResolvedValue([]);
    members.listByNetworkIds.mockResolvedValue([]);
    links.listByNetworkIds.mockResolvedValue([]);
    links.listByMemberIds.mockResolvedValue([]);
    summaries.findByItemId.mockResolvedValue(summary({ appliedHash: 'a'.repeat(64) }));
    nm.listOwned.mockResolvedValue({ rules: [{ ref: LINK_ID, spec: { action: 'allow' } }], entries: [] });

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('applied');

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];

    expect(plan.removeRuleRefs).toEqual([LINK_ID]);
    expect(plan.addRules).toEqual([]);
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, expect.objectContaining({ appliedHash: null }));
  });
});
