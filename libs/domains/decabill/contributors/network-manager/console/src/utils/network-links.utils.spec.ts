import { LINKS_OVERVIEW } from '../testing/network-manager.testing';

import { bondMemberCandidates, bondModeFields, defaultVlanName, vlanParentCandidates } from './network-links.utils';

describe('bonds and VLANs', () => {
  it('offers free physical / dummy members only (never the primary, enslaved, owned or tagged interfaces)', () => {
    expect(bondMemberCandidates(LINKS_OVERVIEW, null).map((iface) => iface.name)).toEqual(['eth2', 'dummy2']);
    expect(
      bondMemberCandidates(LINKS_OVERVIEW, { name: 'bond1', members: ['dummy0', 'dummy1'] }).map((iface) => iface.name),
    ).toEqual(['eth2', 'dummy0', 'dummy1', 'dummy2']);
  });

  it('offers Ethernet-type VLAN parents incl. Layer-2 tunnels, never bond members or Layer-3 links', () => {
    expect(vlanParentCandidates(LINKS_OVERVIEW).map((iface) => iface.name)).toEqual([
      'bond0',
      'eth2',
      'dummy2',
      'bond1',
      'dic-0a1b2c3d',
    ]);
  });

  it('shows mode-dependent fields and proposes names that fit', () => {
    expect(bondModeFields('active-backup')).toEqual({ primary: true, lacpRate: false, xmitHashPolicy: false });
    expect(bondModeFields('802.3ad')).toEqual({ primary: false, lacpRate: true, xmitHashPolicy: true });
    expect(bondModeFields('balance-tlb')).toEqual({ primary: true, lacpRate: false, xmitHashPolicy: true });
    expect(bondModeFields('broadcast')).toEqual({ primary: false, lacpRate: false, xmitHashPolicy: false });
    expect(defaultVlanName('eth0', 100)).toBe('eth0.100');
    expect(defaultVlanName('dic-0a1b2c3d', 4000)).toBeNull();
    expect(defaultVlanName('', 5)).toBeNull();
  });
});
