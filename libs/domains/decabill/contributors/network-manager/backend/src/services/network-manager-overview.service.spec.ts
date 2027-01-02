import { bondHostDetectOutput, RULE_ID } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerOverviewService', () => {
  const {
    addInterfaceOwner,
    entries,
    entriesRepository,
    host,
    overview,
    ownedChanges,
    rulesRepository,
    subscriptionItems,
    summariesRepository,
    reset,
  } = createServicesTest();

  beforeEach(reset);

  const ownedRule = (overrides: Record<string, unknown> = {}) => ({
    id: 'owned-1',
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    backend: 'ufw',
    spec: {
      action: 'allow',
      protocol: 'any',
      portFrom: null,
      portTo: null,
      source: null,
      family: 'both',
      comment: '',
      chain: 'input',
      inInterface: 'dic-*',
      outInterface: null,
      destination: null,
    },
    isProtected: false,
    ownerModule: 'interconnect',
    ownerRef: 'member-1',
    ...overrides,
  });

  it('builds the overview with protected ports and the active backend', async () => {
    const shown = await overview.getOverview('sub-1', 'item-1', customer);

    expect(shown).toMatchObject({
      toolingInstalled: true,
      readOnly: false,
      rollbackSeconds: 120,
      sshPorts: [22],
      agentPort: 17443,
      protectedPorts: [22, 17443],
      primaryInterface: 'eth0',
      firewall: { active: 'ufw', defaultIncomingPolicy: 'deny' },
    });
    expect(summariesRepository.upsertSummary).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item-1', firewallBackend: 'ufw', interfaceCount: 2 }),
    );
  });

  it('exposes owners in the overview', async () => {
    rulesRepository.listByItemId.mockResolvedValue([ownedRule({ id: RULE_ID })]);
    entriesRepository.listByItemId.mockResolvedValue([
      { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, ownerModule: 'interconnect' },
    ]);

    const shown = await overview.getOverview('sub-1', 'item-1', customer);

    expect(shown.firewall.rules.find((rule) => rule.id === RULE_ID)).toMatchObject({
      owner: { module: 'interconnect', label: 'Interconnect' },
      inInterface: 'dic-*',
    });
    expect(shown.forwardingOwners).toEqual({
      ipv4: { module: 'interconnect', label: 'Interconnect' },
      ipv6: null,
    });
  });

  it('detects the private networks including the provider private IP', async () => {
    subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '203.0.113.10', privateIp: '10.0.0.2' },
    });

    const state = await ownedChanges.detectForModule('sub-1', 'item-1');

    expect(state.privateNetworks[0]).toMatchObject({ interface: 'enp7s0', cidr: '10.0.0.0/16', providerMatch: true });
  });

  it('does not confirm private networks that other servers cannot share', async () => {
    subscriptionItems.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '203.0.113.10', privateIp: '10.0.0.2', isPrivateNetworkIsolated: true },
    });

    const state = await ownedChanges.detectForModule('sub-1', 'item-1');

    expect(state.privateNetworks.some((network) => network.providerMatch)).toBe(false);
  });

  describe('on a server with bonds and VLANs', () => {
    const VLAN_ID = '6c1d2e3f-4051-4b6c-9d7e-8f9a0b1c2d3e';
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

    it('refuses addresses on bond members and lists bonds and VLANs in the overview', async () => {
      await expect(
        entries.addAddress('sub-1', 'item-1', { interface: 'eth1', address: '10.0.0.5/24' }, customer),
      ).rejects.toThrow('eth1 is a member of bond0: add the address to the bond');

      entriesRepository.listByItemId.mockResolvedValue([vlanEntry({ name: 'tenant9', parent: 'dic-99999999' })]);

      const shown = await overview.getOverview('sub-1', 'item-1', customer);

      expect(shown.bonds.map((bond) => [bond.name, bond.origin])).toEqual([['bond0', 'system']]);
      expect(shown.vlans.map((vlan) => [vlan.name, vlan.origin, vlan.status])).toEqual([
        ['bond0.100', 'system', 'present'],
        ['tenant9', 'decabill', 'waiting_parent'],
      ]);
      expect(shown.interfaces.find((iface) => iface.name === 'dummy0')).toMatchObject({
        kind: 'dummy',
        origin: 'system',
      });
    });
  });
});
