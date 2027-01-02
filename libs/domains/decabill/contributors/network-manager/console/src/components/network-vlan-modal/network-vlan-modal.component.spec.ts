import { TestBed } from '@angular/core/testing';

import { LINKS_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkChangeRequest, NetworkVlan } from '../../types/network-manager.types';

import { NetworkVlanModalComponent } from './network-vlan-modal.component';

describe('NetworkVlanModalComponent', () => {
  function render(vlan: NetworkVlan | null = null) {
    TestBed.configureTestingModule({ imports: [NetworkVlanModalComponent] });

    const fixture = TestBed.createComponent(NetworkVlanModalComponent);
    const emitted: NetworkChangeRequest[] = [];

    fixture.componentRef.setInput('overview', LINKS_OVERVIEW);
    fixture.componentRef.setInput('vlan', vlan);
    fixture.componentInstance.submitted.subscribe((change) => emitted.push(change));
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return { component: fixture.componentInstance, emitted };
  }

  it('offers Ethernet-type parents incl. Layer-2 tunnels and creates a VLAN with the default name', () => {
    const { component, emitted } = render();

    expect(component['parents']().map((iface) => iface.name)).toEqual([
      'bond0',
      'eth2',
      'dummy2',
      'bond1',
      'dic-0a1b2c3d',
    ]);
    expect(component['parent']()).toBe('bond0');
    expect(component['valid']()).toBe(false);

    component['vlanId'].set('200');
    expect(component['defaultName']()).toBe('bond0.200');
    expect(component['valid']()).toBe(true);
    component['submit']();

    expect(emitted).toEqual([{ type: 'createVlan', vlan: { parent: 'bond0', vlanId: 200 } }]);
  });

  it('needs a custom name when the default does not fit, and validates the id', () => {
    const { component, emitted } = render();

    component['parent'].set('dic-0a1b2c3d');
    component['vlanId'].set('4000');
    expect(component['defaultName']()).toBe('');
    expect(component['valid']()).toBe(false);

    component['name'].set('tenant40');
    component['mtu'].set('1400');
    expect(component['valid']()).toBe(true);
    component['submit']();
    expect(emitted).toEqual([
      { type: 'createVlan', vlan: { parent: 'dic-0a1b2c3d', vlanId: 4000, name: 'tenant40', mtu: 1400 } },
    ]);

    component['vlanId'].set('4095');
    expect(component['valid']()).toBe(false);
  });

  it('edits a Decabill VLAN (parent fixed, default name follows the id)', () => {
    const vlan = LINKS_OVERVIEW.vlans?.[1] ?? null;
    const { component, emitted } = render(vlan);

    expect(component['editing']()).toBe(true);
    expect(component['parent']()).toBe('bond1');
    expect(component['name']()).toBe('');

    component['vlanId'].set('11');
    component['submit']();

    expect(emitted).toEqual([{ type: 'updateVlan', entryId: 'vlan-entry-1', vlan: { vlanId: 11, mtu: 1500 } }]);
  });
});
