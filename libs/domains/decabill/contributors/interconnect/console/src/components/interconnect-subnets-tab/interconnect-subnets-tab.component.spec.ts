import { byTestId as find, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { DETAIL, HUB_ID, LAPTOP, NETWORK_ID, SPOKE } from '../../testing/interconnect.testing';

import { InterconnectSubnetsTabComponent } from './interconnect-subnets-tab.component';

describe('InterconnectSubnetsTabComponent', () => {
  const setup = (members = DETAIL.members) =>
    renderInterconnect(
      InterconnectSubnetsTabComponent,
      { detail: { ...DETAIL, members, subnets: [] }, writable: true },
      {
        subnets: [
          { cidr: '10.0.0.0/16', interface: 'enp7s0', address: '10.0.0.2', family: 'ipv4', providerMatch: true },
        ],
      },
    );

  it('offers detected networks of a gateway', () => {
    const { component, fixture } = setup();

    component.openAdd();
    fixture.detectChanges();

    expect(component.addMemberId).toBe(HUB_ID);
    expect(component.addChoice).toBe('10.0.0.0/16');
    expect(find('interconnect-subnet-device-hint')).toBeNull();
  });

  it('announces a subnet behind an external device by hand, with a hint', () => {
    const { component, fixture, facade, lookups } = setup([SPOKE, LAPTOP]);

    component.openAdd();
    fixture.detectChanges();

    expect(component.addMemberId).toBe(LAPTOP.id);
    expect(lookups.load).not.toHaveBeenCalled();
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

  it('takes a typed network when the networks of the server cannot be read', () => {
    const { component, lookups } = setup();

    lookups.error.text = 'Not now';
    component.openAdd();

    expect(component.candidatesLoading()).toBe(false);
    expect(component.addChoice).toBe(component.manual);
  });

  it('changes the metric and removes a subnet after a question', () => {
    const { component, facade } = setup();
    const row = { ...DETAIL.subnets[0], memberName: 'gateway-1' };

    component.onRowAction(row, 'metric');
    component.metricValue = '20';
    component.submitMetric();
    component.onRowAction(row, 'remove');
    component.confirmRemove();

    expect(facade.mutate.mock.calls).toEqual([
      [{ type: 'updateSubnet', networkId: NETWORK_ID, subnetId: row.id, metric: 20 }],
      [{ type: 'removeSubnet', networkId: NETWORK_ID, subnetId: row.id }],
    ]);
  });

  it('explains what is missing without a gateway or device', () => {
    setup([SPOKE]);

    expect(find('interconnect-subnets-no-member')).not.toBeNull();
    expect(find('interconnect-add-subnet')).toBeNull();
  });
});
