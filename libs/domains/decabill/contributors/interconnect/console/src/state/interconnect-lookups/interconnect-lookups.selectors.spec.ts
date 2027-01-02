import { IDLE_LOOKUP, INITIAL_INTERCONNECT_LOOKUPS } from '../../constants/interconnect-lookups.constants';
import { LIST } from '../../testing/interconnect.testing';

import * as selectors from './interconnect-lookups.selectors';

describe('interconnect lookups selectors', () => {
  it('give each dialog its own answer', () => {
    const networks = { ...IDLE_LOOKUP, data: LIST };
    const lookups = { ...INITIAL_INTERCONNECT_LOOKUPS.lookups, networks };

    expect(selectors.selectInterconnectNetworksLookup.projector(lookups)).toBe(networks);
    expect(selectors.selectInterconnectServicesLookup.projector(lookups)).toBe(IDLE_LOOKUP);
    expect(selectors.selectInterconnectSubnetsLookup.projector(lookups)).toBe(IDLE_LOOKUP);
    expect(selectors.selectInterconnectEndpointsLookup.projector(lookups)).toBe(IDLE_LOOKUP);
    expect(selectors.selectInterconnectDeviceConfigLookup.projector(lookups)).toBe(IDLE_LOOKUP);
    expect(selectors.selectInterconnectOwnerEmails.projector(INITIAL_INTERCONNECT_LOOKUPS)).toEqual({});
  });
});
