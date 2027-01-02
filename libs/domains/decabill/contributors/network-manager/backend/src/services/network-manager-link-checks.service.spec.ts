import { ConflictException } from '@nestjs/common';

import { bondHostDetectOutput, detectOutput } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerLinkChecksService', () => {
  const { addInterfaceOwner, entriesRepository, host, links, reset } = createServicesTest();

  beforeEach(reset);

  const BOND_ID = '5b0c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
  const VLAN_ID = '6c1d2e3f-4051-4b6c-9d7e-8f9a0b1c2d3e';
  const bondEntry = (spec: Record<string, unknown> = {}, ownerModule: string | null = null) => ({
    id: BOND_ID,
    kind: 'bond',
    ownerModule,
    spec: {
      name: 'bond1',
      mode: 'active-backup',
      members: ['dummy0', 'dummy1'],
      miimon: 100,
      primary: 'dummy0',
      lacpRate: null,
      xmitHashPolicy: null,
      mtu: null,
      ...spec,
    },
  });
  const vlanEntry = (spec: Record<string, unknown> = {}) => ({
    id: VLAN_ID,
    kind: 'vlan',
    ownerModule: null,
    spec: { name: 'bond1.10', parent: 'bond1', vlanId: 10, mtu: null, ...spec },
  });

  beforeEach(() => {
    addInterfaceOwner('dic-', 'interconnect', 'Interconnect');
    host.detect.mockResolvedValue(parseNetworkHostState(bondHostDetectOutput()));
  });

  afterEach(() => {
    entriesRepository.findByIdAndItemId.mockReset();
  });

  it('refuses the primary interface, enslaved, non-Ethernet and module-owned members', async () => {
    const create = (members: string[], name = 'bond1') =>
      links.createBond('sub-1', 'item-1', { name, members }, customer);

    await expect(create(['bond0'])).rejects.toThrow(
      'Only physical or dummy interfaces can join a bond (bond0 is bond)',
    );
    await expect(create(['eth0'])).rejects.toThrow('eth0 is already a member of bond0');
    await expect(create(['dic-0a1b2c3d'])).rejects.toThrow('Only physical or dummy interfaces');
    await expect(create(['eth9'])).rejects.toThrow('Unknown interface eth9');
    await expect(create(['dummy0'], 'eth2')).rejects.toBeInstanceOf(ConflictException);
    await expect(create(['dummy0'], 'dic-x')).rejects.toThrow(
      'The name dic-x is reserved for interfaces of Interconnect: choose another name',
    );

    // Single-NIC server: the NIC carries the default route.
    host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
    await expect(create(['eth0'])).rejects.toThrow('eth0 carries the default route (SSH) and cannot join a bond');
    expect(host.applyWithConfirmation).not.toHaveBeenCalled();
  });

  it('refuses members with Decabill addresses, VLANs or another bond', async () => {
    entriesRepository.listByItemId.mockResolvedValue([
      { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'dummy0', address: '10.9.0.1/24' } },
      { id: 'v1', kind: 'vlan', ownerModule: null, spec: { name: 'eth2.5', parent: 'eth2', vlanId: 5 } },
      bondEntry({ name: 'bond7', members: ['dummy1'] }),
    ]);

    const create = (members: string[]) => links.createBond('sub-1', 'item-1', { name: 'bond1', members }, customer);

    await expect(create(['dummy0'])).rejects.toThrow(
      'dummy0 has addresses, routes or NAT rules managed by Decabill (address 10.9.0.1/24): remove them first',
    );
    await expect(create(['eth2'])).rejects.toThrow('eth2 carries VLANs (eth2.5)');
    await expect(create(['dummy1'])).rejects.toThrow('dummy1 is already a member of bond7');
  });

  it('refuses deleting a bond while addresses, routes or VLANs use it, listing them', async () => {
    entriesRepository.findByIdAndItemId.mockResolvedValue(bondEntry());
    entriesRepository.listByItemId.mockResolvedValue([
      bondEntry(),
      vlanEntry(),
      { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'bond1', address: '10.1.0.1/24' } },
      {
        id: 'r1',
        kind: 'route',
        ownerModule: 'interconnect',
        spec: { interface: 'bond1', destination: '10.2.0.0/16' },
      },
    ]);

    await expect(links.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toThrow(
      'bond1 is still in use: remove address 10.1.0.1/24, route 10.2.0.0/16, VLAN bond1.10 first',
    );

    entriesRepository.listByItemId.mockResolvedValue([bondEntry()]);
    await links.deleteBond('sub-1', 'item-1', BOND_ID, customer);
    expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).not.toContain('bond bond1');
    expect(entriesRepository.deleteById).toHaveBeenCalledWith(BOND_ID);
  });

  it('refuses VLANs on Layer-3 interfaces, bond members, unknown parents and taken ids', async () => {
    const create = (parent: string, vlanId: number) =>
      links.createVlan('sub-1', 'item-1', { parent, vlanId }, customer);

    await expect(create('dic-1111aaaa', 5)).rejects.toThrow(
      'VLAN tagging needs an Ethernet-type interface (dic-1111aaaa is wireguard)',
    );
    await expect(create('eth0', 5)).rejects.toThrow('eth0 is a member of bond0: tag the bond instead');
    await expect(create('bond0.100', 5)).rejects.toThrow('VLANs on VLANs are not supported');
    await expect(create('eth9', 5)).rejects.toThrow('Unknown interface eth9');
    await expect(create('bond0', 100)).rejects.toThrow('VLAN 100 exists on bond0 already');
    await expect(create('dic-0a1b2c3d', 7)).rejects.toThrow('reserved for interfaces of Interconnect');
    await expect(
      links.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 101, name: 'eth2' }, customer),
    ).rejects.toThrow('An interface named eth2 exists already');
    await expect(
      links.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 100, name: 'other' }, customer),
    ).rejects.toThrow('VLAN 100 exists on bond0 already');
  });
});
