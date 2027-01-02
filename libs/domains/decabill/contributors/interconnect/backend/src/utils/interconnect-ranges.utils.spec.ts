import {
  interconnectAsnRange,
  interconnectNetworkPrefixLength,
  interconnectPortRange,
} from './interconnect-ranges.utils';

describe('interconnect-ranges.utils', () => {
  const environment = { ...process.env };

  afterEach(() => {
    process.env = { ...environment };
  });

  it('keeps the prefix inside the pool', () => {
    expect(interconnectNetworkPrefixLength()).toBe(24);

    process.env['BILLING_INTERCONNECT_OVERLAY_POOL_V4'] = '10.200.0.0/20';
    process.env['BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH'] = '16';

    expect(interconnectNetworkPrefixLength()).toBe(20);
  });

  it('takes the default for reversed ranges', () => {
    expect(interconnectPortRange()).toEqual({ start: 51_820, end: 52_819 });
    expect(interconnectAsnRange()).toEqual({ start: 4_200_000_000, end: 4_200_099_999 });

    Object.assign(process.env, {
      BILLING_INTERCONNECT_PORT_RANGE_START: '60000',
      BILLING_INTERCONNECT_PORT_RANGE_END: '50000',
      BILLING_INTERCONNECT_ASN_RANGE_START: '4200000500',
      BILLING_INTERCONNECT_ASN_RANGE_END: '4200000100',
    });

    expect(interconnectPortRange()).toEqual({ start: 51_820, end: 52_819 });
    expect(interconnectAsnRange()).toEqual({ start: 4_200_000_000, end: 4_200_099_999 });
  });
});
