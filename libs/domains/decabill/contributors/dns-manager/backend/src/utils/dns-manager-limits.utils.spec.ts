import { parseDnsAccess, resolveDnsManagerLimits } from './dns-manager-limits.utils';

describe('limits of the DNS add-on', () => {
  it('falls back to the defaults', () => {
    const limits = resolveDnsManagerLimits(null);

    expect(limits).toMatchObject({ allowCustomerZones: false });
    expect(resolveDnsManagerLimits({ DNS_DEFAULT_ACCESS: 'owner', DNS_RECORD_QUOTA: 'many' })).toEqual(limits);
  });

  it('accepts a limit of 0 and never a negative one', () => {
    const limits = resolveDnsManagerLimits(undefined);

    expect(resolveDnsManagerLimits({ DNS_RECORD_QUOTA: '0' }).recordQuota).toBe(0);
    expect(resolveDnsManagerLimits({ DNS_RECORD_QUOTA: '-1' }).recordQuota).toBe(limits.recordQuota);
  });

  it.each(['true', ' YES ', '1'])('allows own domains with "%s"', (value) => {
    expect(resolveDnsManagerLimits({ DNS_ALLOW_CUSTOMER_ZONES: value }).allowCustomerZones).toBe(true);
  });

  it('only knows read and write', () => {
    expect(parseDnsAccess('read', 'write')).toBe('read');
    expect(parseDnsAccess('admin', 'read')).toBe('read');
  });
});
