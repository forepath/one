import {
  addonModuleKindsOf,
  isDomainProvider,
  registerAddonModuleKinds,
  registerProviderKind,
  serviceKindOf,
} from './service-kind.utils';

describe('service kinds', () => {
  it('treats providers and add-on modules without a kind as server ones', () => {
    registerProviderKind('kind-test-registrar', 'domain');
    registerProviderKind('kind-test-cloud', undefined);
    registerAddonModuleKinds('kind-test-module', []);

    expect(isDomainProvider('kind-test-registrar')).toBe(true);
    expect(isDomainProvider('kind-test-cloud')).toBe(false);
    expect(isDomainProvider(null)).toBe(false);
    expect(addonModuleKindsOf('kind-test-module')).toEqual(['server']);
    expect(serviceKindOf(null)).toBe('server');
    expect(serviceKindOf({ provider: 'kind-test-registrar', allowedProviders: [] })).toBe('domain');
    expect(serviceKindOf({ provider: 'kind-test-registrar', allowedProviders: ['kind-test-cloud'] })).toBe('server');
  });
});
