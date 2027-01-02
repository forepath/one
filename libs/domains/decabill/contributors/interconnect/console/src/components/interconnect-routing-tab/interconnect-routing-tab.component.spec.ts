import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, HUB_ID, NETWORK_ID, SECTIONS } from '../../testing/interconnect.testing';

import { InterconnectRoutingTabComponent } from './interconnect-routing-tab.component';

describe('InterconnectRoutingTabComponent', () => {
  const peer = {
    id: 'peer-1',
    memberId: HUB_ID,
    peerAddress: '192.0.2.1',
    peerAsn: 65010,
    bfd: false,
    description: 'Office',
    passwordSet: true,
  };
  const setup = () => renderInterconnect(InterconnectRoutingTabComponent, { detail: DETAIL, writable: true });

  it('shows the routing and changes it', () => {
    const { component, facade } = setup();

    expect(component.facts().map((fact) => fact.value)).toEqual([
      'Dynamic routing (OSPF, BGP)',
      '4200000001',
      '0.0.0.0',
      'On',
    ]);

    component.openRouting();
    component.editArea = 'backbone';
    component.submitRouting();

    expect(facade.mutate).not.toHaveBeenCalled();

    component.editArea = '1';
    component.submitRouting();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'updateRouting',
      networkId: NETWORK_ID,
      mode: 'dynamic',
      ospfArea: '1',
      bfd: true,
    });
  });

  it('adds a neighbour and does not keep its password', () => {
    const { component, facade } = setup();

    component.openPeer(null);
    component.peerAddress = '192.0.2.1';
    component.peerAsn = '0';

    expect(component.peerValid()).toBe(false);

    component.peerAsn = '65010';
    component.peerPassword = 'secret';
    component.submitPeer();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addBgpPeer',
      networkId: NETWORK_ID,
      input: { memberId: HUB_ID, peerAddress: '192.0.2.1', peerAsn: 65010, bfd: false, password: 'secret' },
    });
    expect(component.peerPassword).toBe('');
  });

  it('keeps the password of a neighbour unless it is changed or removed', () => {
    const { component, facade } = setup();
    const update = {
      type: 'updateBgpPeer',
      networkId: NETWORK_ID,
      peerId: 'peer-1',
      bfd: false,
      description: 'Office',
    };

    component.onPeerAction(peer, 'edit');
    component.submitPeer();
    component.onPeerAction(peer, 'edit');
    component.peerClearPassword = true;
    component.submitPeer();

    expect(facade.mutate.mock.calls).toEqual([[update], [{ ...update, password: '' }]]);
  });

  it('removes a neighbour after a question', () => {
    const { component, facade } = setup();

    component.onPeerAction(peer, 'remove');
    component.confirmRemove();

    expect(facade.mutate).toHaveBeenCalledWith({ type: 'removeBgpPeer', networkId: NETWORK_ID, peerId: 'peer-1' });
  });

  it('says when dynamic routing is off on the platform', () => {
    const { fixture, facade } = setup();

    expect(byTestId('interconnect-dynamic-disabled')).toBeNull();

    facade.sections$.next({ ...SECTIONS, routing: { ...SECTIONS.routing!, dynamicRoutingEnabled: false } });
    fixture.detectChanges();

    expect(byTestId('interconnect-dynamic-disabled')).not.toBeNull();
  });
});
