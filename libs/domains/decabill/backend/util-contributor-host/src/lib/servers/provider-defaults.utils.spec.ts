import {
  fallbackRegionOf,
  fallbackServerTypeOf,
  isRegionOfProvider,
  registerProviderProvisioningDefaults,
} from './provider-defaults.utils';

describe('provider-defaults.utils', () => {
  it('keeps the historic fallback for unknown providers and prototype keys', () => {
    expect(fallbackRegionOf('unknown')).toBe('fsn1');
    expect(fallbackServerTypeOf('constructor')).toBe('cx11');
    expect(fallbackServerTypeOf(null)).toBe('cx11');
  });

  it('takes the values of providers and checks regions only when they are known', () => {
    expect(isRegionOfProvider('plugin', 'anything')).toBe(true);
    registerProviderProvisioningDefaults('plugin', { region: 'r1', serverType: 't1', regions: ['r1'] });
    registerProviderProvisioningDefaults('plugin', {});
    expect([fallbackRegionOf('plugin'), fallbackServerTypeOf('plugin')]).toEqual(['r1', 't1']);
    expect(isRegionOfProvider('plugin', 'fsn1')).toBe(false);
    expect(isRegionOfProvider('plugin', 'r1')).toBe(true);
  });
});
