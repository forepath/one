import { DETAIL, HUB, HUB_ID, LAPTOP, SPOKE } from '../testing/interconnect.testing';

import { gatewayMembers, hasTransitMember, subnetMembers } from './interconnect-members.utils';

describe('members', () => {
  it('finds gateways and transit members', () => {
    expect(subnetMembers(DETAIL.members)).toEqual([HUB, LAPTOP]);
    expect(gatewayMembers(DETAIL.members).map((member) => member.id)).toEqual([HUB_ID]);
    expect(hasTransitMember(DETAIL.members)).toBe(true);
    expect(hasTransitMember([SPOKE, LAPTOP])).toBe(false);
    // An external device is never a transit member.
    expect(hasTransitMember([{ ...LAPTOP, role: 'hub' }])).toBe(false);
  });
});
