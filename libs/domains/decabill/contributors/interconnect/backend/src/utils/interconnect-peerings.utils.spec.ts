import { network } from '../testing/interconnect-rows.testing';

import { assertNoCrossOverlap, hashPeeringToken, noProposal } from './interconnect-peerings.utils';

describe('interconnect-peerings.utils', () => {
  it('hashes tokens', () => {
    expect(hashPeeringToken('token')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashPeeringToken('token')).not.toBe(hashPeeringToken('other'));
  });

  it('refuses prefixes that are on the other side already', () => {
    expect(() => assertNoCrossOverlap(['10.1.0.0/24'], ['10.2.0.0/24'], network())).not.toThrow();
    expect(() => assertNoCrossOverlap(['10.2.0.0/25'], ['10.2.0.0/24'], null)).toThrow(
      'The prefix 10.2.0.0/25 overlaps 10.2.0.0/24 of the other network',
    );
    expect(() => assertNoCrossOverlap(['10.200.0.0/25'], [], network())).toThrow('overlaps 10.200.0.0/24');
  });

  it('says that there is nothing to confirm', () => {
    expect(noProposal().getResponse()).toMatchObject({ code: 'INTERCONNECT_PEERING_NO_PROPOSAL' });
  });
});
