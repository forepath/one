import { outboundAddresses } from './outbound-addresses.utils';

describe('outboundAddresses', () => {
  afterEach(() => delete process.env.BILLING_OUTBOUND_ADDRESSES);

  it('keeps valid addresses once', () => {
    expect(outboundAddresses()).toEqual([]);
    process.env.BILLING_OUTBOUND_ADDRESSES = '192.0.2.1, 2001:db8::1;192.0.2.1 <script>';
    expect(outboundAddresses()).toEqual(['192.0.2.1', '2001:db8::1']);
  });
});
