import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { bondHostDetectOutput, CHANGE_ID } from '../testing/network-detect.testing';
import { admin, createServicesTest, customer, moduleRow } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerAccessService', () => {
  const {
    addInterfaceOwner,
    entriesRepository,
    firewall,
    host,
    links,
    overview,
    subscriptionAddons,
    subscriptionItems,
    reset,
  } = createServicesTest();

  beforeEach(reset);

  const VLAN_ID = '6c1d2e3f-4051-4b6c-9d7e-8f9a0b1c2d3e';

  beforeEach(() => {
    addInterfaceOwner('dic-', 'interconnect', 'Interconnect');
    host.detect.mockResolvedValue(parseNetworkHostState(bondHostDetectOutput()));
  });

  afterEach(() => {
    entriesRepository.findByIdAndItemId.mockReset();
  });

  describe('access', () => {
    it('hides foreign services and services without the add-on', async () => {
      await expect(overview.getOverview('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
        NotFoundException,
      );

      subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([]);
      await expect(overview.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('closes suspended services to customers only', async () => {
      subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'item-1',
        subscriptionId: 'sub-1',
        providerReference: 'srv-1',
        provisioningStatus: 'active',
        suspendedAt: new Date(),
      });

      await expect(overview.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(overview.getOverview('sub-1', 'item-1', admin)).resolves.toBeDefined();
    });

    it('makes the Network Manager read-only for customers when the catalog add-on says so', async () => {
      subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' })]);

      await expect(
        firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect((await overview.getOverview('sub-1', 'item-1', customer)).readOnly).toBe(true);
      expect((await overview.getOverview('sub-1', 'item-1', admin)).readOnly).toBe(false);
      await expect(
        firewall.createRule('sub-1', 'item-1', { action: 'allow', protocol: 'tcp', port: '443' }, admin),
      ).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'applied',
      });
    });
  });

  it('reads the config from the live catalog add-on, never from order-time snapshots', async () => {
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([
      { ...moduleRow({ NETWORK_CUSTOMER_ACCESS: 'Read' }), configSnapshot: { NETWORK_CUSTOMER_ACCESS: 'write' } },
    ]);

    expect((await overview.getOverview('sub-1', 'item-1', customer)).readOnly).toBe(true);

    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([
      { ...moduleRow({}), configSnapshot: { NETWORK_CUSTOMER_ACCESS: 'read', NETWORK_ROLLBACK_SECONDS: '600' } },
    ]);

    expect(await overview.getOverview('sub-1', 'item-1', customer)).toMatchObject({
      readOnly: false,
      rollbackSeconds: 120,
    });
  });

  it('follows the customer access rules (read-only add-on, suspension) and lets admins write', async () => {
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([moduleRow({ NETWORK_CUSTOMER_ACCESS: 'read' })]);
    await expect(
      links.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, customer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(links.createVlan('sub-1', 'item-1', { parent: 'bond0', vlanId: 5 }, customer)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(links.createBond('sub-1', 'item-1', { name: 'bond1', members: ['dummy0'] }, admin)).resolves.toEqual({
      changeId: CHANGE_ID,
      status: 'applied',
    });

    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([moduleRow()]);
    subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      suspendedAt: new Date(),
    });
    await expect(links.deleteVlan('sub-1', 'item-1', VLAN_ID, customer)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
