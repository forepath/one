import '@angular/localize/init';

import { dnsZoneStatusTone, emptyDnsZoneForm, toCreateDnsZoneInput } from './dns-zones-page.component';

describe('DNS zones page helpers', () => {
  it('builds create requests per bind mode', () => {
    const form = {
      ...emptyDnsZoneForm('cloudflare'),
      name: ' example.com ',
      providerZoneRef: ' ref ',
      isServiceHostnameZone: true,
    };

    expect(toCreateDnsZoneInput(form)).toEqual({
      name: 'example.com',
      kind: 'platform',
      providerType: 'cloudflare',
      providerZoneRef: 'ref',
      isServiceHostnameZone: true,
      allowCustomerSubdomains: false,
      description: null,
    });
    expect(toCreateDnsZoneInput({ ...form, bindMode: 'create' })).toEqual(
      expect.objectContaining({ createAtProvider: true }),
    );
    expect(toCreateDnsZoneInput({ ...form, bindMode: 'lookup' })).not.toHaveProperty('providerZoneRef');
  });

  it('drops platform-only flags for customer zones', () => {
    const input = toCreateDnsZoneInput({
      ...emptyDnsZoneForm(),
      name: 'c.example',
      kind: 'customer',
      isServiceHostnameZone: true,
      allowCustomerSubdomains: true,
    });

    expect(input.isServiceHostnameZone).toBe(false);
    expect(input.allowCustomerSubdomains).toBe(false);
  });

  it('maps status tones', () => {
    expect(dnsZoneStatusTone('active')).toBe('success');
    expect(dnsZoneStatusTone('pending')).toBe('warning');
    expect(dnsZoneStatusTone('error')).toBe('danger');
  });
});
