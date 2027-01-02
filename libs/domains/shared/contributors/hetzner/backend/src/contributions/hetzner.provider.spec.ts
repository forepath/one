import { cloudProvider, createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { HetznerClient } from '../clients/hetzner.client';

import { HETZNER_PROVIDER } from './hetzner.provider';

describe('HETZNER_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(HETZNER_PROVIDER, {} as never)).toBeNull();
    expect(HETZNER_PROVIDER.client).toBe(HetznerClient);
    expect(HETZNER_PROVIDER.currency).toBe('EUR');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(HETZNER_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'HETZNER_API_TOKEN',
    ]);
  });

  it('needs a token', () => {
    expect(() => createCloudProviderClient(HETZNER_PROVIDER, { HETZNER_API_TOKEN: ' ' })).toThrow(
      'HETZNER_API_TOKEN is not set',
    );
    expect(createCloudProviderClient(HETZNER_PROVIDER, { HETZNER_API_TOKEN: 'token' })).toBeInstanceOf(HetznerClient);
  });
});
