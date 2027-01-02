import { OVERVIEW, OWNED_OVERVIEW } from '../testing/network-manager.testing';

import {
  formatBytes,
  formatRuleInterfaces,
  isInterfaceUp,
  unownedInterfaceNames,
  usableInterfaceNames,
} from './network-format.utils';

describe('network formats', () => {
  it('writes sizes', () => {
    expect(formatBytes(1048576)).toBe('1.0 MiB');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(null)).toBe('-');
  });

  it('writes the interfaces of a rule', () => {
    expect(formatRuleInterfaces({ chain: 'forward', inInterface: 'dic-*', outInterface: null }, 'Any')).toBe(
      'dic-* > Any',
    );
    expect(formatRuleInterfaces({ chain: 'input', inInterface: 'enp7s0', outInterface: null }, 'Any')).toBe('enp7s0');
    expect(formatRuleInterfaces({ chain: 'input', inInterface: null, outInterface: null }, 'Any')).toBe('Any');
  });

  it('tells which interfaces are up and which can be used', () => {
    const [first] = OVERVIEW.interfaces;

    expect(isInterfaceUp({ ...first, state: 'DOWN' })).toBe(false);
    expect(usableInterfaceNames(OVERVIEW)).toEqual(['enp7s0', 'eth0']);
    expect(usableInterfaceNames(OWNED_OVERVIEW)).toContain('dic-0a1b2c3d');
    expect(unownedInterfaceNames(OWNED_OVERVIEW)).toEqual(['enp7s0', 'eth0']);
    expect(usableInterfaceNames(null)).toEqual([]);
  });
});
