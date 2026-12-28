import {
  fallbackRegionOf,
  fallbackServerTypeOf,
  isRegionOfProvider,
  registerProviderProvisioningDefaults,
} from './provider-defaults.utils';

describe('provider-defaults.utils', () => {
  it('knows the fallbacks of every built-in provider', () => {
    expect([fallbackRegionOf('hetzner'), fallbackServerTypeOf('hetzner')]).toEqual(['fsn1', 'cx11']);
    expect([fallbackRegionOf('digital-ocean'), fallbackServerTypeOf('digital-ocean')]).toEqual(['fra1', 's-1vcpu-1gb']);
    expect([fallbackRegionOf('vultr'), fallbackServerTypeOf('vultr')]).toEqual(['fra', 'vc2-1c-1gb']);
    expect([fallbackRegionOf('linode'), fallbackServerTypeOf('linode')]).toEqual(['eu-central', 'g6-nanode-1']);
    expect([fallbackRegionOf('aws'), fallbackServerTypeOf('aws')]).toEqual(['eu-central-1', 't3.micro']);
    expect([fallbackRegionOf('azure'), fallbackServerTypeOf('azure')]).toEqual([
      'germanywestcentral',
      'Standard_B2ats_v2',
    ]);
    expect([fallbackRegionOf('dataforest'), fallbackServerTypeOf('dataforest')]).toEqual(['fra01', 'entry-c1-m2-s20']);
  });

  it('keeps the historic fallback for unknown providers and prototype keys', () => {
    expect(fallbackRegionOf('unknown')).toBe('fsn1');
    expect(fallbackServerTypeOf('constructor')).toBe('cx11');
    expect(fallbackServerTypeOf(null)).toBe('cx11');
  });

  it('takes plugin values and checks regions only when they are known', () => {
    expect(isRegionOfProvider('plugin', 'anything')).toBe(true);
    registerProviderProvisioningDefaults('plugin', { region: 'r1', serverType: 't1', regions: ['r1'] });
    registerProviderProvisioningDefaults('plugin', {});
    expect([fallbackRegionOf('plugin'), fallbackServerTypeOf('plugin')]).toEqual(['r1', 't1']);
    expect(isRegionOfProvider('plugin', 'fsn1')).toBe(false);
    expect(isRegionOfProvider('plugin', 'r1')).toBe(true);
  });
});
