import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OWNED_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkMasquerade } from '../../types/network-manager.types';

import { NetworkForwardingComponent } from './network-forwarding.component';

const NAT: NetworkMasquerade = { id: 'm', interface: 'eth0', source: '10.0.0.0/8', family: 'ipv4', owner: null };

describe('NetworkForwardingComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkForwardingComponent>;
  let component: NetworkForwardingComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkForwardingComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkForwardingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  let asked: NetworkConfirmation[];

  beforeEach(() => {
    asked = [];
    component.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
  });

  it('switches forwarding per family', () => {
    expect(findByTestId(fixture, 'network-manager-forwarding')).not.toBeNull();
    component['setForwarding']('ipv6', true);
    expect(facade.apply).toHaveBeenCalledWith({ type: 'setForwarding', family: 'ipv6', enabled: true });
  });

  it('locks what another add-on needs', () => {
    facade.overview$.next(OWNED_OVERVIEW);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-forwarding-owner')?.textContent).toContain('Managed by Interconnect');
    expect(component['rowMenu']({ ...NAT, owner: { module: 'interconnect', label: 'Interconnect' } })).toEqual([]);
  });

  it('asks before it removes a NAT rule', () => {
    expect(component['rowMenu'](NAT)).toHaveLength(1);
    component['chooseAction'](NAT, 'delete');
    expect(facade.apply).not.toHaveBeenCalled();
    asked[0].run();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'removeMasquerade', entryId: 'm' });
  });
});
