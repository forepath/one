import { cloudProvider, createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { LinodeClient } from '../clients/linode.client';

import { LINODE_PROVIDER } from './linode.provider';

describe('LINODE_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(LINODE_PROVIDER, {} as never)).toBeNull();
    expect(LINODE_PROVIDER.client).toBe(LinodeClient);
    expect(LINODE_PROVIDER.currency).toBe('USD');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(LINODE_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'LINODE_API_TOKEN',
    ]);
  });

  it('needs a token', () => {
    expect(() => createCloudProviderClient(LINODE_PROVIDER, { LINODE_API_TOKEN: ' ' })).toThrow(
      'LINODE_API_TOKEN is not set',
    );
    expect(createCloudProviderClient(LINODE_PROVIDER, { LINODE_API_TOKEN: 'token' })).toBeInstanceOf(LinodeClient);
  });
});
