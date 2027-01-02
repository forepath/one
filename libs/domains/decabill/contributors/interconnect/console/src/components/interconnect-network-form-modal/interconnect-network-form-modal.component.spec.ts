import { byTestId, renderInterconnect } from '../../testing/interconnect-tabs.testing';
import { NETWORK, NETWORK_ID } from '../../testing/interconnect.testing';

import { InterconnectNetworkFormModalComponent } from './interconnect-network-form-modal.component';

describe('InterconnectNetworkFormModalComponent', () => {
  const setup = (inputs: Record<string, unknown> = {}) =>
    renderInterconnect(InterconnectNetworkFormModalComponent, { open: true, ...inputs });

  it('creates a network and stays open until it exists', () => {
    const { component, facade } = setup();

    expect(component.valid()).toBe(false);

    component.name = ' Office mesh ';
    component.mtu = '100';
    expect(component.valid()).toBe(false);

    component.mtu = '1400';
    component.ipv4Cidr = '10.9.0.0/16';
    component.submit();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'createNetwork',
      input: {
        name: 'Office mesh',
        description: '',
        defaultTransport: 'wireguard',
        defaultPolicy: 'allow',
        mtu: 1400,
        ipv4Cidr: '10.9.0.0/16',
        ipv6: true,
      },
    });
    expect(component.open()).toBe(true);
  });

  it('shows the error of a new network in the dialog', () => {
    const { fixture, facade } = setup();

    facade.actionError$.next('The address range overlaps');
    fixture.detectChanges();

    expect(byTestId('interconnect-network-modal-error')?.textContent).toContain('The address range overlaps');
  });

  it('changes a network without its address ranges and closes', () => {
    const { component, facade } = setup({ network: NETWORK });

    component.name = 'Branch mesh';
    component.defaultTransport = 'gre';
    component.submit();

    expect(component.unencrypted()).toBe(true);
    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'updateNetwork',
      networkId: NETWORK_ID,
      input: {
        name: 'Branch mesh',
        description: 'Servers and laptops',
        defaultTransport: 'gre',
        defaultPolicy: 'allow',
        mtu: null,
      },
    });
    expect(component.open()).toBe(false);
  });
});
