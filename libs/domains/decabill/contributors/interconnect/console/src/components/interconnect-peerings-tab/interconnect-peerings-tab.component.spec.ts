import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, HUB_ID, NETWORK_ID, SECTIONS } from '../../testing/interconnect.testing';

import { InterconnectPeeringsTabComponent } from './interconnect-peerings-tab.component';

describe('InterconnectPeeringsTabComponent', () => {
  const setup = (adminMode = false) =>
    renderInterconnect(InterconnectPeeringsTabComponent, { detail: DETAIL, writable: true, adminMode });

  it('confirms or rejects the prefix proposal of the other side', () => {
    const { component: peerings, facade } = setup();
    const row = peerings.peerings()[0];

    expect(byTestId('interconnect-peerings-proposal')).not.toBeNull();
    expect(peerings.proposalText(row)).toContain('10.50.0.0/15');
    expect(peerings.rowMenu(row).map((item) => item.id)).toEqual([
      'confirmPrefixes',
      'rejectPrefixes',
      'prefixes',
      'revoke',
    ]);

    peerings.onRowAction(row, 'confirmPrefixes');
    expect(peerings.proposalConfirmText()).toContain('10.50.0.0/15');
    peerings.confirmProposal();
    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'confirmPeeringPrefixes',
      networkId: NETWORK_ID,
      peeringId: 'peering-1',
    });

    peerings.onRowAction(row, 'rejectPrefixes');
    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'rejectPeeringPrefixes',
      networkId: NETWORK_ID,
      peeringId: 'peering-1',
    });
  });

  it('shows the invitation token once; accepting is customer only', () => {
    const { fixture, component: peerings, facade, notify } = setup();

    expect(byTestId('interconnect-accept-invitation')).not.toBeNull();

    peerings.openCreate();
    peerings.prefixesText = '10.200.1.0/24, 0.0.0.0/0';

    expect(peerings.prefixesValid()).toBe(false);

    // Public and oversized prefixes are refused with their own message.
    peerings.prefixesText = '8.8.8.0/24';

    expect(peerings.prefixesValid()).toBe(false);
    expect(peerings.prefixesError()).toContain('Only private networks');

    peerings.prefixesText = '10.200.1.0/24\n10.0.0.0/16';
    peerings.submitCreate();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'createPeering',
      networkId: NETWORK_ID,
      gatewayMemberId: HUB_ID,
      prefixes: ['10.200.1.0/24', '10.0.0.0/16'],
    });

    facade.lastResult$.next({
      mutation: { type: 'createPeering', networkId: NETWORK_ID, gatewayMemberId: HUB_ID, prefixes: [] },
      result: {
        id: 'peering-2',
        status: 'pending',
        side: 'a',
        networkId: NETWORK_ID,
        gatewayMemberId: HUB_ID,
        prefixes: [],
        pendingPrefixes: null,
        remote: null,
        expiresAt: '2026-12-25T08:00:00.000Z',
        linkId: null,
        createdAt: '2026-12-22T08:00:00.000Z',
        token: 'a'.repeat(43),
      },
    });
    fixture.detectChanges();

    expect(peerings.invitation()?.token).toBe('a'.repeat(43));
    expect(notify.success).not.toHaveBeenCalled();

    peerings.closeToken();

    expect(peerings.invitation()).toBeNull();

    peerings.openAccept();
    peerings.tokenValue = 'short';

    expect(peerings.tokenValid()).toBe(false);

    peerings.tokenValue = 'b'.repeat(43);
    peerings.submitAccept();

    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'acceptPeering',
      networkId: NETWORK_ID,
      token: 'b'.repeat(43),
      gatewayMemberId: HUB_ID,
      prefixes: ['10.200.1.0/24'],
    });
  });

  it('says that an extension waits for the other side', () => {
    const { facade, notify } = setup();
    const peering = { ...SECTIONS.peerings![0], pendingPrefixes: ['10.0.0.0/16'] };

    facade.lastResult$.next({
      mutation: { type: 'updatePeering', networkId: NETWORK_ID, peeringId: peering.id, prefixes: ['10.0.0.0/16'] },
      result: peering,
    });

    expect(notify.info).toHaveBeenCalledWith(
      "The extension waits for the other side's confirmation; the current prefixes stay until then.",
    );
  });

  it('does not let staff accept an invitation', () => {
    setup(true);

    expect(byTestId('interconnect-create-invitation')).not.toBeNull();
    expect(byTestId('interconnect-accept-invitation')).toBeNull();
  });

  it('revokes a peering after a question', () => {
    const { component, facade } = setup();

    component.onRowAction(component.peerings()[0], 'revoke');
    component.confirmRevoke();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'revokePeering',
      networkId: NETWORK_ID,
      peeringId: 'peering-1',
    });
  });
});
