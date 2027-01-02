import { HOST_TUNNELS } from '@decabill/network-manager-api';

import { createServicesTest } from '../testing/network-services-test.testing';

describe('NetworkManagerOwnersService', () => {
  const { addInterfaceOwner, extensions, owners, reset } = createServicesTest();

  beforeEach(reset);

  it('finds owners by the longest prefix, and the first one keeps a prefix', () => {
    addInterfaceOwner('dic-', 'interconnect', 'Interconnect');
    addInterfaceOwner('dic-', 'other', 'Other');
    addInterfaceOwner('dic-x', 'special', ' ');

    expect(owners.findInterfaceOwner('dic-0a1b2c3d')).toEqual({ module: 'interconnect', label: 'Interconnect' });
    expect(owners.findInterfaceOwner('dic-x1')).toEqual({ module: 'special', label: 'special' });
    expect(owners.findInterfaceOwner('eth0')).toBeNull();
  });

  it('stops the start because of a wrong prefix', () => {
    expect(() => owners.onModuleInit()).not.toThrow();
    addInterfaceOwner('Bad Prefix', 'x', 'X');
    expect(() => owners.onModuleInit()).toThrow('Invalid interface owner prefix');
  });

  it('collects the tunnels of all add-ons', async () => {
    const listTunnels = jest.fn(async (id: string) => [{ protocol: 'udp', port: 51820, source: id }]);

    for (const key of ['interconnect', 'other']) {
      extensions.push({ point: HOST_TUNNELS.id, registration: { key }, value: { listTunnels } });
    }

    expect(await owners.listTunnels('item-1')).toHaveLength(2);
    expect(listTunnels).toHaveBeenCalledWith('item-1');
  });

  it('protects what belongs to another add-on', () => {
    expect(() => owners.assertNotOwned(null)).not.toThrow();
    expect(() => owners.assertNotOwned('interconnect')).toThrow('Managed by Interconnect');
    expect(() => owners.assertNotOwned('unknown')).toThrow('Managed by unknown');
  });
});
