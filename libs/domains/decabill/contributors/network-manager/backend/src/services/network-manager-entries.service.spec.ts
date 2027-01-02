import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { detectOutput } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerEntriesService', () => {
  const { addInterfaceOwner, entries, entriesRepository, host, reset } = createServicesTest();

  beforeEach(reset);

  describe('network', () => {
    it('adds an address through the state file', async () => {
      await entries.addAddress('sub-1', 'item-1', { interface: 'eth0', address: '198.51.100.5' }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('addr eth0 198.51.100.5/32');
      expect(change.rollback).toContain('ip addr del 198.51.100.5/32 dev eth0');
      expect(entriesRepository.save).toHaveBeenCalled();
    });

    it('refuses routes on the interfaces of another module', async () => {
      addInterfaceOwner('dic-', 'interconnect', 'Interconnect');

      const state = parseNetworkHostState(detectOutput());

      host.detect.mockResolvedValue({
        ...state,
        interfaces: [
          ...state.interfaces,
          { ...state.interfaces[0], name: 'dic-44e4df8b', loopback: false, addresses: [] },
        ],
      });

      await expect(
        entries.addRoute('sub-1', 'item-1', { destination: '10.9.0.0/16', interface: 'dic-44e4df8b' }, customer),
      ).rejects.toThrow('Managed by Interconnect');
      expect(host.applyWithConfirmation).not.toHaveBeenCalled();
    });

    it('refuses unknown interfaces, existing routes and the primary interface going down', async () => {
      await expect(
        entries.addAddress('sub-1', 'item-1', { interface: 'eth9', address: '198.51.100.5' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        entries.addRoute('sub-1', 'item-1', { destination: '10.20.0.0/16', gateway: '10.0.0.1' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(entries.setLinkState('sub-1', 'item-1', 'eth0', { state: 'down' }, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        entries.setLinkState('sub-1', 'item-1', 'eth0;id', { state: 'up' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('brings a secondary interface down with an automatic way back', async () => {
      await entries.setLinkState('sub-1', 'item-1', 'enp7s0', { state: 'down' }, customer);

      expect(host.applyWithConfirmation.mock.calls[0][1]).toMatchObject({
        apply: 'ip link set dev enp7s0 down',
        rollback: 'ip link set dev enp7s0 up',
      });
    });

    it('turns forwarding on with the previous value as rollback', async () => {
      await entries.setForwarding('sub-1', 'item-1', { family: 'ipv4', enabled: true }, customer);

      const [, change] = host.applyWithConfirmation.mock.calls[0];

      expect(change.files[0].content).toContain('forward ipv4');
      expect(change.apply).toContain('sysctl -qw net.ipv4.ip_forward=1');
      expect(change.rollback).toContain('sysctl -qw net.ipv4.ip_forward=0');
    });

    it('removes only entries of the right kind', async () => {
      entriesRepository.findByIdAndItemId.mockResolvedValue({ id: 'entry-x', kind: 'route', spec: {} });

      await expect(entries.removeAddress('sub-1', 'item-1', 'entry-x', customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
