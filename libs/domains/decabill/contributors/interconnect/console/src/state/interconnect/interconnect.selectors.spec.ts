import { INITIAL_INTERCONNECT } from '../../constants/interconnect-initial-state.constants';
import { DETAIL, LIST, SERVICE_OVERVIEW } from '../../testing/interconnect.testing';

import * as selectors from './interconnect.selectors';

describe('interconnect selectors', () => {
  it('start without networks and limits', () => {
    expect(selectors.selectInterconnectNetworks.projector(null)).toEqual([]);
    expect(selectors.selectInterconnectLimits.projector(null)).toBeNull();
    expect(selectors.selectInterconnectNetworks.projector(LIST)).toBe(LIST.items);
  });

  it('let customers write only with access and a service, and staff always', () => {
    const state = { ...INITIAL_INTERCONNECT, detail: DETAIL };
    const readOnly = { ...state, detail: { ...DETAIL, readOnly: true } };
    const withoutService = { ...state, detail: { ...DETAIL, serviceRequired: true } };
    const rights = (value: typeof state): boolean[] => [
      selectors.selectInterconnectReadOnly.projector(value),
      selectors.selectInterconnectDetailEditable.projector(value),
      selectors.selectInterconnectDetailWritable.projector(value),
    ];

    expect(rights(state)).toEqual([false, true, true]);
    expect(rights(readOnly)).toEqual([true, false, false]);
    expect(rights(withoutService)).toEqual([false, true, false]);
    expect(rights({ ...readOnly, adminMode: true })).toEqual([false, true, true]);
    expect(rights(INITIAL_INTERCONNECT as typeof state)).toEqual([false, false, false]);
  });

  it('read the service tab', () => {
    const service = { ...INITIAL_INTERCONNECT.service, overview: SERVICE_OVERVIEW, loading: true, error: 'Not now' };

    expect(selectors.selectInterconnectServiceOverview.projector(service)).toBe(SERVICE_OVERVIEW);
    expect(selectors.selectInterconnectServiceLoading.projector(service)).toBe(true);
    expect(selectors.selectInterconnectServiceError.projector(service)).toBe('Not now');
  });
});
