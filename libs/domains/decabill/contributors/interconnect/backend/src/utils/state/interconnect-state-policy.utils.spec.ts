import { network, baseInput } from '../../testing/interconnect-desired-state.testing';

import { computeHostDesiredState } from './interconnect-desired-state.utils';
describe('interconnect-state-policy.utils', () => {
  describe('network uses', () => {
    const PORTS = [{ protocol: 'udp' as const, portFrom: 4789, portTo: 4789 }];
    const uses = [
      { networkId: network.id, moduleKey: 'container-manager', memberIds: ['h', 's', 'gone'], ports: PORTS },
      { networkId: 'other', moduleKey: 'x', memberIds: ['h'], ports: PORTS },
    ];
    const without = computeHostDesiredState({ ...baseInput, itemId: 'item-h' });

    it('opens the ports between the IPv4 addresses of the members on the links of the network', () => {
      const state = computeHostDesiredState({ ...baseInput, itemId: 'item-h', networkUses: uses });

      expect(state.uses).toEqual([
        {
          module: 'container-manager',
          members: expect.arrayContaining(['10.200.3.1/32']),
          ports: PORTS,
          interfaces: state.policy[0].interfaces,
          local: true,
          forwards: true,
        },
      ]);
      expect(state.uses[0].members).toHaveLength(2);
      // The rules of the customer stay what they are.
      expect(state.policy).toEqual(without.policy);
      expect(without.uses).toEqual([]);
    });

    it('leaves members out that neither take part nor forward', () => {
      const other = [{ ...uses[0], memberIds: ['h', 'g'] }];
      const spoke = computeHostDesiredState({ ...baseInput, itemId: 'item-s', networkUses: other });
      const hub = computeHostDesiredState({
        ...baseInput,
        itemId: 'item-h',
        networkUses: [{ ...other[0], memberIds: ['s', 'g'] }],
      });

      expect(spoke.uses).toEqual([]);
      expect(hub.uses).toEqual([expect.objectContaining({ local: false, forwards: true })]);
    });
  });
});
