import { INTERCONNECT_WARNING_CODES } from '../constants/interconnect-warnings.constants';

import { interconnectWarning } from './interconnect-warnings.utils';

describe('interconnect-warnings.utils', () => {
  it('builds structured warnings with an English fallback message', () => {
    expect(interconnectWarning('INTERCONNECT_EXTERNAL_WITHOUT_HUB')).toEqual({
      code: 'INTERCONNECT_EXTERNAL_WITHOUT_HUB',
      message: 'External members need a hub or gateway server to connect to',
    });
    expect(interconnectWarning('INTERCONNECT_PSK_LOST', { linkId: 'l-1' })).toEqual({
      code: 'INTERCONNECT_PSK_LOST',
      params: { linkId: 'l-1' },
      message: 'Link l-1: the pre-shared key is gone; rotate it with the external device',
    });
  });

  it('has a message for every code', () => {
    for (const code of INTERCONNECT_WARNING_CODES) {
      expect(
        interconnectWarning(code, { linkId: 'l', memberId: 'm', cidr: '10.0.0.0/8', transport: 'gre' }).message,
      ).not.toHaveLength(0);
    }
  });
});
