import { cloudProvider, createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { DigitalOceanClient } from '../clients/digital-ocean.client';

import { DIGITAL_OCEAN_PROVIDER } from './digital-ocean.provider';

describe('DIGITAL_OCEAN_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(DIGITAL_OCEAN_PROVIDER, {} as never)).toBeNull();
    expect(DIGITAL_OCEAN_PROVIDER.client).toBe(DigitalOceanClient);
    expect(DIGITAL_OCEAN_PROVIDER.currency).toBe('USD');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(DIGITAL_OCEAN_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'DIGITALOCEAN_API_TOKEN',
    ]);
  });

  it('needs a token', () => {
    expect(() => createCloudProviderClient(DIGITAL_OCEAN_PROVIDER, { DIGITALOCEAN_API_TOKEN: ' ' })).toThrow(
      'DIGITALOCEAN_API_TOKEN is not set',
    );
    expect(createCloudProviderClient(DIGITAL_OCEAN_PROVIDER, { DIGITALOCEAN_API_TOKEN: 'token' })).toBeInstanceOf(
      DigitalOceanClient,
    );
  });
});
