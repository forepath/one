import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';

import { registerTestClouds } from '../testing/clouds.testing';

import { isPlanOrderable, resolveOrderProvider, usablePlanProviders } from './provider-availability.utils';

describe('provider availability', () => {
  beforeAll(() => registerTestClouds());

  const saved = { ...process.env };

  beforeEach(() => {
    registerProviderEnvDefaultFields(
      'aws',
      ['AWS_PROVISIONING_ACCESS_KEY_ID', 'AWS_PROVISIONING_SECRET_ACCESS_KEY'].map((envKey) => ({
        envKey,
        label: envKey,
        sensitive: true,
        type: 'string',
        required: true,
      })),
    );
    delete process.env['HETZNER_API_TOKEN'];
    delete process.env['AWS_PROVISIONING_ACCESS_KEY_ID'];
    delete process.env['AWS_PROVISIONING_SECRET_ACCESS_KEY'];
  });

  afterAll(() => {
    process.env = saved;
  });

  const serviceType = { provider: 'hetzner', allowedProviders: ['hetzner', 'aws'] };
  const plan = { allowCustomerProviderSelection: true, allowedProviders: [] };

  it('offers a provider only with a complete credential set', () => {
    expect(usablePlanProviders(plan, serviceType)).toEqual([]);
    process.env['AWS_PROVISIONING_ACCESS_KEY_ID'] = 'AKIA';
    expect(usablePlanProviders(plan, serviceType)).toEqual([]);
    process.env['AWS_PROVISIONING_SECRET_ACCESS_KEY'] = 'secret';
    expect(usablePlanProviders(plan, serviceType)).toEqual(['aws']);
    expect(usablePlanProviders(plan, { ...serviceType, providerDefaults: { HETZNER_API_TOKEN: 'token' } })).toEqual([
      'hetzner',
      'aws',
    ]);
  });

  it('preselects the first provider with credentials, but never replaces a pinned or requested one', () => {
    const withAws = {
      ...serviceType,
      providerDefaults: { AWS_PROVISIONING_ACCESS_KEY_ID: 'a', AWS_PROVISIONING_SECRET_ACCESS_KEY: 'b' },
    };

    expect(resolveOrderProvider(withAws, plan)).toBe('aws');
    expect(resolveOrderProvider(withAws, plan, { provider: 'hetzner' })).toBe('hetzner');
    expect(resolveOrderProvider(withAws, { allowCustomerProviderSelection: false })).toBe('hetzner');
  });

  it('keeps plans without deployment and customer cloud plans orderable', () => {
    expect(isPlanOrderable(plan, serviceType)).toBe(false);
    expect(isPlanOrderable({ ...plan, customerCloudAccountMode: 'required' }, serviceType)).toBe(true);
    expect(isPlanOrderable(plan, null)).toBe(true);
    expect(isPlanOrderable(plan, { provider: null })).toBe(true);
  });
});
