import '@angular/localize/init';

import { InterconnectWarningPipe, interconnectWarningText } from './interconnect.warnings';

describe('interconnect warnings', () => {
  it('localizes known codes with their params', () => {
    expect(
      interconnectWarningText({ code: 'INTERCONNECT_EXTERNAL_WITHOUT_HUB', message: 'External members need a hub' }),
    ).toBe('External devices need a server with the role hub or gateway to connect to.');
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS',
        params: { linkId: 'l-1', cidr: '10.0.0.0/16' },
        message: 'raw',
      }),
    ).toBe(
      'The range 10.0.0.0/16 of link l-1 contains the address of the other end and is not routed through the link.',
    );
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING',
        params: { linkId: 'l-2', transport: 'gre' },
        message: 'raw',
      }),
    ).toBe('Link l-2 (gre) needs the addresses of both ends.');
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_PEERING_PREFIX_REJECTED',
        params: { peeringId: 'p-1', cidr: '10.0.0.0/24', conflict: '10.0.0.3' },
        message: 'raw',
      }),
    ).toBe(
      'The prefix 10.0.0.0/24 shared by a peering partner overlaps 10.0.0.3 on this server and is not routed here.',
    );
  });

  it('localizes subnet problems', () => {
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_SUBNET_UNREACHABLE',
        params: { subnetId: 's', cidr: '10.201.0.0/24' },
        message: 'raw',
      }),
    ).toContain('A server announces the subnet 10.201.0.0/24 but has no connection to it');
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_SUBNET_REJECTED',
        params: { subnetId: 's', cidr: '10.0.5.0/24', conflict: '10.0.0.0/16' },
        message: 'raw',
      }),
    ).toBe('The announced subnet 10.0.5.0/24 overlaps 10.0.0.0/16 on a server and is not routed there.');
  });

  it('localizes stale endpoint pins', () => {
    expect(
      interconnectWarningText({
        code: 'INTERCONNECT_ENDPOINT_PIN_STALE',
        params: { linkId: 'l-3', address: '10.0.0.9' },
        message: 'raw',
      }),
    ).toBe(
      'The pinned endpoint 10.0.0.9 of link l-3 is no longer detected on the server. The endpoint is chosen automatically until you change the selection.',
    );
  });

  it('falls back to the API message for unknown codes and plain strings', () => {
    expect(interconnectWarningText({ code: 'INTERCONNECT_SOMETHING_NEW', message: 'Something new' })).toBe(
      'Something new',
    );
    expect(interconnectWarningText('plain text')).toBe('plain text');
    expect(new InterconnectWarningPipe().transform(null)).toBe('');
  });
});
