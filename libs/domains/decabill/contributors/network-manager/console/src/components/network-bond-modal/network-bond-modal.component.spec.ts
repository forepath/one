import { TestBed } from '@angular/core/testing';

import { LINKS_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkChangeRequest } from '../../types/network-manager.types';

import { NetworkBondModalComponent } from './network-bond-modal.component';

describe('NetworkBondModalComponent', () => {
  function render(bond: (typeof LINKS_OVERVIEW.bonds & object)[number] | null = null) {
    TestBed.configureTestingModule({ imports: [NetworkBondModalComponent] });

    const fixture = TestBed.createComponent(NetworkBondModalComponent);
    const emitted: NetworkChangeRequest[] = [];

    fixture.componentRef.setInput('overview', LINKS_OVERVIEW);
    fixture.componentRef.setInput('bond', bond);
    fixture.componentInstance.submitted.subscribe((change) => emitted.push(change));
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, el: document.body, emitted };
  }

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  it('offers free members and shows only the fields of the chosen mode', () => {
    const { fixture, component, el } = render();

    expect(component['memberItems']().map((item) => item.id)).toEqual(['eth2', 'dummy2']);
    expect(testId(el, 'network-manager-bond-primary')).not.toBeNull();
    expect(testId(el, 'network-manager-bond-lacp')).toBeNull();

    component['setMode']('802.3ad');
    fixture.detectChanges();

    expect(testId(el, 'network-manager-bond-primary')).toBeNull();
    expect(testId(el, 'network-manager-bond-lacp')).not.toBeNull();
    expect(testId(el, 'network-manager-bond-hash')).not.toBeNull();
  });

  it('creates a bond with only the options of its mode', () => {
    const { component, emitted } = render();

    expect(component['valid']()).toBe(false);
    component['name'].set('bond2');
    component['setMembers'](['eth2', 'dummy2']);
    component['primary'].set('dummy2');
    component['mtu'].set('9000');
    expect(component['valid']()).toBe(true);

    component['setMode']('802.3ad');
    component['lacpRate'].set('fast');
    component['submit']();

    expect(emitted).toEqual([
      {
        type: 'createBond',
        bond: { name: 'bond2', mode: '802.3ad', members: ['eth2', 'dummy2'], miimon: 100, lacpRate: 'fast', mtu: 9000 },
      },
    ]);
    expect(component.open()).toBe(false);
  });

  it('refuses invalid names and numbers and drops a primary that left the members', () => {
    const { component } = render();

    component['name'].set('Bond 2');
    component['setMembers'](['eth2']);
    expect(component['valid']()).toBe(false);

    component['name'].set('bond2');
    component['miimon'].set('20000');
    expect(component['valid']()).toBe(false);

    component['miimon'].set('100');
    component['primary'].set('eth2');
    component['setMembers'](['dummy2']);
    expect(component['primary']()).toBe('');
    expect(component['valid']()).toBe(true);
  });

  it('edits a Decabill bond (name fixed, current members selectable, cleared options sent)', () => {
    const bond = LINKS_OVERVIEW.bonds?.[1] ?? null;
    const { component, emitted } = render(bond);

    expect(component['editing']()).toBe(true);
    expect(component['name']()).toBe('bond1');
    expect(component['members']()).toEqual(['dummy0', 'dummy1']);
    expect(component['memberItems']().map((item) => item.id)).toEqual(['eth2', 'dummy0', 'dummy1', 'dummy2']);

    component['setMode']('balance-rr');
    component['submit']();

    expect(emitted).toEqual([
      {
        type: 'updateBond',
        entryId: 'bond-entry-1',
        bond: {
          mode: 'balance-rr',
          members: ['dummy0', 'dummy1'],
          miimon: 100,
          primary: null,
          lacpRate: '',
          xmitHashPolicy: '',
          mtu: 1500,
        },
      },
    ]);
  });
});
