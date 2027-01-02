import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { clickTestId, createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW, OWNED_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkAddress, NetworkInterface } from '../../types/network-manager.types';

import { NetworkInterfaceComponent } from './network-interface.component';

describe('NetworkInterfaceComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkInterfaceComponent>;
  let component: NetworkInterfaceComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkInterfaceComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkInterfaceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  let asked: NetworkConfirmation[];

  beforeEach(() => {
    asked = [];
    component.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
  });

  function open(id: string): void {
    facade.selected$.next({ type: 'interface', id });
    fixture.detectChanges();
  }

  it('never offers to bring the primary interface down', () => {
    open('eth0');
    expect(findByTestId(fixture, 'network-manager-interface')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-link-down')).toBeNull();
  });

  it('brings an interface up at once, and asks before it goes down', () => {
    const iface = OVERVIEW.interfaces.find(({ name }) => name === 'enp7s0') as NetworkInterface;

    open('enp7s0');
    clickTestId(fixture, 'network-manager-link-up');
    expect(facade.apply).toHaveBeenCalledWith({ type: 'setLinkState', interface: 'enp7s0', state: 'up' });

    component['setLinkState'](iface, 'down');
    expect(facade.apply).toHaveBeenCalledTimes(1);
    asked[0].run();
    expect(facade.apply).toHaveBeenLastCalledWith({ type: 'setLinkState', interface: 'enp7s0', state: 'down' });
  });

  it('locks interfaces of another add-on', () => {
    facade.overview$.next(OWNED_OVERVIEW);
    open('dic-0a1b2c3d');

    expect(findByTestId(fixture, 'network-manager-interface-owner')).not.toBeNull();

    for (const action of ['link-up', 'link-down', 'add-address']) {
      expect(findByTestId(fixture, `network-manager-${action}`)).toBeNull();
    }
  });

  it('removes only addresses that were added through Decabill', () => {
    const [server] = OVERVIEW.interfaces.find(({ name }) => name === 'eth0')?.addresses ?? [];
    const managed = { ...server, managed: true, entryId: 'entry-1', owner: null };

    expect(component['rowMenu']({ ...server, managed: false })).toEqual([]);
    expect(component['rowMenu']({ ...managed, owner: { module: 'x', label: 'X' } })).toEqual([]);
    expect(component['rowMenu'](managed)).toHaveLength(1);

    component['chooseAction']({ ...managed, entryId: null }, 'delete');
    expect(asked).toEqual([]);
    component['chooseAction'](managed, 'delete');
    asked[0].run();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'removeAddress', entryId: 'entry-1' });
  });

  it('says where an address comes from', () => {
    const [address] = OVERVIEW.interfaces.find(({ name }) => name === 'eth0')?.addresses ?? [];
    const originOf = (change: Partial<NetworkAddress>): unknown =>
      component['columns']
        .find(({ id }) => id === 'origin')
        ?.value?.({ ...address, managed: false, dynamic: false, owner: null, ...change });

    expect(originOf({ owner: { module: 'x', label: 'Interconnect' } })).toBe('Interconnect');
    expect(originOf({ managed: true })).toBe('Decabill');
    expect(originOf({ dynamic: true })).toBe('DHCP / SLAAC');
    expect(originOf({})).toBe('Server');
  });
});
