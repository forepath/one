import { stripPlatformControlledConfig } from './requested-config.utils';

describe('stripPlatformControlledConfig', () => {
  it('drops prices, platform resources and provider-scoped keys and keeps customer settings', () => {
    const requested = {
      billingBasePrice: 0,
      billingCurrencyPricing: { source: 'fixed', amount: 0 },
      diskSizeGb: 4096,
      firewallId: 1,
      securityGroupId: 'sg-1',
      subnetId: 'subnet-1',
      serverTypeByProvider: {},
      pluginNetwork: 'x',
      region: 'fsn1',
      serverType: 'cx23',
    };

    expect(stripPlatformControlledConfig(requested, [{ accountScopedConfigKeys: ['pluginNetwork'] }, {}])).toEqual({
      region: 'fsn1',
      serverType: 'cx23',
    });
    expect(requested.billingBasePrice).toBe(0);
  });

  it('accepts a missing configuration', () => {
    expect(stripPlatformControlledConfig(undefined)).toEqual({});
  });
});
