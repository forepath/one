import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { InterconnectService } from '../../../interconnect.service';
import { InterconnectFacade } from '../../../state/interconnect.facade';
import { createInterconnectFacadeMock } from '../../../state/interconnect.facade.mock';
import { DETAIL, HUB_ID, LAPTOP, NETWORK_ID, SPOKE } from '../../../state/interconnect.test-fixtures';

import { InterconnectSubnetsTabComponent } from './interconnect-subnets-tab.component';

describe('InterconnectSubnetsTabComponent', () => {
  const api = { getSubnetCandidates: jest.fn() };
  const find = (id: string) => document.querySelector(`[data-testid="${id}"]`);

  function setup(members = DETAIL.members) {
    const facade = createInterconnectFacadeMock(() => jest.fn());

    TestBed.configureTestingModule({
      imports: [InterconnectSubnetsTabComponent],
      providers: [
        { provide: InterconnectFacade, useValue: facade },
        { provide: InterconnectService, useValue: api },
      ],
    });

    const fixture = TestBed.createComponent(InterconnectSubnetsTabComponent);

    fixture.componentRef.setInput('detail', { ...DETAIL, members, subnets: [] });
    fixture.componentRef.setInput('writable', true);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, facade };
  }

  beforeEach(() => {
    api.getSubnetCandidates
      .mockReset()
      .mockReturnValue(of([{ cidr: '10.0.0.0/16', interface: 'enp7s0', address: '10.0.0.2', providerMatch: true }]));
  });

  it('offers detected networks of a gateway', () => {
    const { component, fixture } = setup();

    component.openAdd();
    fixture.detectChanges();

    expect(component.addMemberId).toBe(HUB_ID);
    expect(component.addChoice).toBe('10.0.0.0/16');
    expect(find('interconnect-subnet-device-hint')).toBeNull();
  });

  it('announces a subnet behind an external device by hand, with a hint', () => {
    const { component, fixture, facade } = setup([SPOKE, LAPTOP]);

    component.openAdd();
    fixture.detectChanges();

    expect(component.addMemberId).toBe(LAPTOP.id);
    expect(api.getSubnetCandidates).not.toHaveBeenCalled();
    expect(find('interconnect-subnet-device-hint')).not.toBeNull();

    component.addCidr = '10.201.0.0/24';
    component.submitAdd();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addSubnet',
      networkId: NETWORK_ID,
      memberId: LAPTOP.id,
      cidr: '10.201.0.0/24',
      metric: 100,
      source: 'manual',
    });
  });

  it('explains what is missing without a gateway or device', () => {
    setup([SPOKE]);

    expect(find('interconnect-subnets-no-member')).not.toBeNull();
    expect(find('interconnect-add-subnet')).toBeNull();
  });
});
