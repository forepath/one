import { LINKS_OVERVIEW, OVERVIEW } from '../testing/network-manager.testing';

import { firewallFacts, interfaceFacts } from './network-facts.utils';

describe('network facts', () => {
  it('shows kind, origin and bond of an interface', () => {
    const valueOf = (index: number, key: string): unknown =>
      interfaceFacts(LINKS_OVERVIEW.interfaces[index]).find((fact) => fact.key === key)?.value;

    expect(valueOf(8, 'kind')).toBe('VLAN 10 (bond1)');
    expect(valueOf(8, 'origin')).toBe('Decabill');
    expect(valueOf(1, 'master')).toBe('bond0');
  });

  it('describes the firewall', () => {
    const facts = firewallFacts({
      ...OVERVIEW,
      os: null,
      firewall: {
        ...OVERVIEW.firewall,
        active: null,
        backends: [{ name: 'ufw', installed: true, active: false, detail: 'inactive' }],
      },
    });

    expect(Object.fromEntries(facts.map(({ key, value }) => [key, value]))).toMatchObject({
      activeFirewall: 'No firewall active',
      defaultPolicy: 'deny',
      installed: 'ufw (inactive)',
      protectedPorts: '22, 17443',
      os: '-',
    });
  });
});
