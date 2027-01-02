import { cloudProvider, createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { VultrClient } from '../clients/vultr.client';

import { VULTR_PROVIDER } from './vultr.provider';

describe('VULTR_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(VULTR_PROVIDER, {} as never)).toBeNull();
    expect(VULTR_PROVIDER.client).toBe(VultrClient);
    expect(VULTR_PROVIDER.currency).toBe('USD');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(VULTR_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual(['VULTR_API_KEY']);
  });

  it('only offers larger types, because disks never shrink', () => {
    expect(VULTR_PROVIDER.growsOnly).toBe(true);
  });

  it('needs an API key', () => {
    expect(() => createCloudProviderClient(VULTR_PROVIDER, {})).toThrow('VULTR_API_KEY is not set');
    expect(createCloudProviderClient(VULTR_PROVIDER, { VULTR_API_KEY: 'key' })).toBeInstanceOf(VultrClient);
  });
});
