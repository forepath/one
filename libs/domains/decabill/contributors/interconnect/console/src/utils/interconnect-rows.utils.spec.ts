import { DETAIL, HUB, HUB_ID, LAPTOP, LINK, SPOKE } from '../testing/interconnect.testing';

import {
  buildLinkRows,
  buildSubnetRows,
  endpointCandidateLabel,
  linkEndPinnable,
  linkHasEndpointPin,
} from './interconnect-rows.utils';

describe('rows', () => {
  it('labels endpoint candidates and knows which link ends can be pinned', () => {
    const words = { private: 'private', public: 'public' };

    expect(
      endpointCandidateLabel(
        { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
        words,
      ),
    ).toBe('10.0.0.2 (enp7s0, private 10.0.0.0/16)');
    expect(
      endpointCandidateLabel(
        { address: '188.245.50.150', family: 'ipv4', kind: 'public', interface: null, cidr: null },
        words,
      ),
    ).toBe('188.245.50.150 (public)');
    expect(linkEndPinnable(LINK, [HUB, SPOKE], 'a')).toBe(true);
    expect(linkEndPinnable({ memberAId: HUB_ID, memberBId: LAPTOP.id }, [HUB, LAPTOP], 'b')).toBe(false);
    expect(linkEndPinnable({ memberAId: null, memberBId: HUB_ID }, [HUB], 'a')).toBe(false);
    expect(linkHasEndpointPin(LINK)).toBe(false);
    expect(linkHasEndpointPin({ endpointPinA: null, endpointPinB: '10.0.0.3' })).toBe(true);
  });

  it('builds link and subnet rows with member names', () => {
    const [row] = buildLinkRows([LINK], DETAIL.members);

    expect(row.endA).toBe('gateway-1');
    expect(row.endB).toBe('db-1');
    expect(buildLinkRows([{ ...LINK, memberBId: 'abcdef12-0000' }], DETAIL.members)[0].endB).toBe('abcdef12');
    // The other customer's end of a peering link is hidden.
    expect(buildLinkRows([{ ...LINK, memberBId: null, readOnly: true }], DETAIL.members)[0].endB).toBe('Other network');
    expect(buildSubnetRows(DETAIL.subnets, DETAIL.members)[0].memberName).toBe('gateway-1');
  });
});
