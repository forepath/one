import { DETAIL, LINK, SERVICE_OVERVIEW, SETTLED_DETAIL } from '../testing/interconnect.testing';

import { interconnectDetailNeedsPolling, interconnectServiceNeedsPolling } from './interconnect-polling.utils';

describe('polling', () => {
  it('goes on while members or links of a network are on their way', () => {
    expect(interconnectDetailNeedsPolling(DETAIL)).toBe(true);
    expect(interconnectDetailNeedsPolling({ ...SETTLED_DETAIL, links: [{ ...LINK, status: 'pending' }] })).toBe(true);
    expect(interconnectDetailNeedsPolling(SETTLED_DETAIL)).toBe(false);
    expect(interconnectDetailNeedsPolling(null)).toBe(false);
  });

  it('goes on while the server is being prepared', () => {
    const settled = { ...SERVICE_OVERVIEW, links: [LINK] };

    expect(interconnectServiceNeedsPolling(settled)).toBe(false);
    expect(interconnectServiceNeedsPolling({ ...settled, toolingBusy: true })).toBe(true);
    expect(interconnectServiceNeedsPolling({ ...settled, networkManagerReadiness: 'pending' })).toBe(true);
    expect(interconnectServiceNeedsPolling(SERVICE_OVERVIEW)).toBe(true);
    expect(interconnectServiceNeedsPolling(null)).toBe(false);
  });
});
