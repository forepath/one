import { NotFoundException } from '@nestjs/common';

import { bondHostDetectOutput, CHANGE_ID } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerLinksService', () => {
  const { addInterfaceOwner, auditLog, changesRepository, entriesRepository, events, host, links, reset } =
    createServicesTest();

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

  it('creates a bond through network.conf with the apply program upgraded first, persisted after confirmation', async () => {
    await expect(
      links.createBond(
        'sub-1',
        'item-1',
        { name: 'bond1', members: ['dummy0', 'dummy1'], primary: 'dummy0' },
        customer,
      ),
    ).resolves.toEqual({ changeId: CHANGE_ID, status: 'applied' });

    const [, change] = host.applyWithConfirmation.mock.calls[0];

    expect(change.files[0].content).toContain('bond bond1 active-backup 100 dummy0 - - - dummy0,dummy1');
    expect(change.apply.split('\n')).toHaveLength(2);
    expect(change.apply).toMatch(
      /decabill-network-apply\.tmp && chmod 700 .*\n\/usr\/local\/sbin\/decabill-network-apply$/,
    );
    expect(change.rollback).toBe('/usr/local/sbin/decabill-network-apply');
    expect(changesRepository.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bond.create' }));
    expect(entriesRepository.save).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bond' }));
    expect(auditLog.log).toHaveBeenCalled();
    expect(events.publish).toHaveBeenCalled();
  });

  it('does not persist a bond whose change was rolled back', async () => {
    host.applyWithConfirmation.mockResolvedValue({ outcome: 'rolled_back' });

    await links.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, customer);

    expect(entriesRepository.save).not.toHaveBeenCalled();
  });

  it('updates a Decabill bond (mode change drops mode-specific options) and never system bonds', async () => {
    entriesRepository.findByIdAndItemId.mockImplementation(async () => bondEntry());
    entriesRepository.listByItemId.mockResolvedValue([bondEntry()]);

    await links.updateBond('sub-1', 'item-1', BOND_ID, { mode: '802.3ad', lacpRate: 'fast' }, customer);

    const [, change] = host.applyWithConfirmation.mock.calls[0];

    expect(change.files[0].content).toContain('bond bond1 802.3ad 100 - fast layer2 - dummy0,dummy1');
    expect(entriesRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ spec: expect.objectContaining({ mode: '802.3ad', primary: null }) }),
    );

    // System bonds have no entry: nothing to address.
    entriesRepository.findByIdAndItemId.mockResolvedValue(null);
    await expect(links.updateBond('sub-1', 'item-1', BOND_ID, { miimon: 50 }, customer)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(links.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toBeInstanceOf(NotFoundException);

    // Bonds of another module and entries of another kind.
    entriesRepository.findByIdAndItemId.mockResolvedValue(bondEntry({}, 'interconnect'));
    await expect(links.deleteBond('sub-1', 'item-1', BOND_ID, customer)).rejects.toThrow('Managed by Interconnect');
    entriesRepository.findByIdAndItemId.mockResolvedValue(vlanEntry());
    await expect(links.deleteBond('sub-1', 'item-1', VLAN_ID, customer)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates VLANs on the primary interface, system bonds and Layer-2 tunnels of other modules', async () => {
    await links.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 200 }, customer);
    await links.createVlan('sub-1', 'item-1', { parent: 'dic-0a1b2c3d', vlanId: 5, name: 'tenant5' }, customer);

    expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).toContain('vlan bond0.200 bond0 200 -');
    expect(host.applyWithConfirmation.mock.calls[1][1].files[0].content).toContain('vlan tenant5 dic-0a1b2c3d 5 -');
    expect(entriesRepository.save).toHaveBeenCalledTimes(2);
  });

  it('updates a VLAN (default name follows the id) and refuses renaming it while in use', async () => {
    entriesRepository.findByIdAndItemId.mockImplementation(async () => vlanEntry({ parent: 'eth2', name: 'eth2.10' }));
    entriesRepository.listByItemId.mockResolvedValue([vlanEntry({ parent: 'eth2', name: 'eth2.10' })]);

    await links.updateVlan('sub-1', 'item-1', VLAN_ID, { vlanId: 11 }, customer);
    expect(host.applyWithConfirmation.mock.calls[0][1].files[0].content).toContain('vlan eth2.11 eth2 11 -');

    entriesRepository.listByItemId.mockResolvedValue([
      vlanEntry({ parent: 'eth2', name: 'eth2.10' }),
      { id: 'a1', kind: 'address', ownerModule: null, spec: { interface: 'eth2.10', address: '10.1.0.1/24' } },
    ]);
    await expect(links.updateVlan('sub-1', 'item-1', VLAN_ID, { vlanId: 12 }, customer)).rejects.toThrow(
      'eth2.10 is still in use: remove address 10.1.0.1/24 first',
    );
    await expect(links.deleteVlan('sub-1', 'item-1', VLAN_ID, customer)).rejects.toThrow('still in use');
    // The MTU can change while it is in use.
    await links.updateVlan('sub-1', 'item-1', VLAN_ID, { mtu: 1400 }, customer);
    expect(host.applyWithConfirmation.mock.calls[1][1].files[0].content).toContain('vlan eth2.10 eth2 10 1400');
  });
});
