import { CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';
import { BadRequestException } from '@nestjs/common';

import { VULTR_ENV_DEFAULT_FIELDS, registerProviderEnvDefaultFields } from '../../utils/provider-env-defaults.utils';
import { AWS_PROVIDER_METADATA } from '../aws/aws-provider.constants';
import { AZURE_PROVIDER_METADATA } from '../azure/azure-provider.constants';
import { DATAFOREST_PROVIDER_METADATA } from '../dataforest/dataforest-provider.constants';
import { LINODE_PROVIDER_METADATA } from '../linode/linode-provider.constants';
import { VULTR_PROVIDER_METADATA } from '../vultr/vultr-provider.constants';

import { createCloudProviderModule } from './cloud-provider.module-factory';

describe('createCloudProviderModule', () => {
  const client = {
    createServer: jest.fn(),
    deleteServer: jest.fn(),
    getServer: jest.fn(),
    listLocations: jest.fn(),
    listServerTypes: jest.fn(),
    listOsImages: jest.fn(),
    checkAvailability: jest.fn(),
    verifyCredentials: jest.fn(),
  };
  const createClient = jest.fn((..._args: unknown[]) => client);
  const redisCache = { getJson: jest.fn(), setJson: jest.fn(), get: jest.fn(), set: jest.fn(), getOrSet: jest.fn() };
  const saved = process.env['VULTR_API_KEY'];
  const module = () =>
    createCloudProviderModule({
      providerId: 'vultr',
      displayName: 'Vultr',
      catalogCurrency: 'USD',
      redisCache: redisCache as never,
      createClient: createClient as never,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    registerProviderEnvDefaultFields('vultr', VULTR_ENV_DEFAULT_FIELDS);
    process.env['VULTR_API_KEY'] = 'platform-key';
  });

  afterAll(() => {
    if (saved === undefined) {
      delete process.env['VULTR_API_KEY'];
    } else {
      process.env['VULTR_API_KEY'] = saved;
    }
  });

  it('creates servers with the credentials of the call, never the platform ones of a customer account', async () => {
    client.createServer.mockResolvedValue({ serverId: 'id-1' });

    await module().provision!(
      {
        name: 'web',
        serverType: 'vc2-1c-1gb',
        location: 'fra',
        userData: Buffer.from('#cloud-config').toString('base64'),
        osImage: 'debian-13',
      } as never,
      { strict: true, apiToken: 'customer', values: { VULTR_API_KEY: 'customer' } },
    );

    expect(createClient).toHaveBeenCalledWith('vultr', { VULTR_API_KEY: 'customer' });
    expect(client.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'fra', image: 'debian-13', userData: '#cloud-config' }),
    );
  });

  it('refuses strict credentials without values instead of using the platform key', async () => {
    await expect(module().deprovision!('id-1', { strict: true })).rejects.toThrow();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('never swaps an incomplete credential set for the platform key', async () => {
    await expect(module().deprovision!('id-1', { values: {} })).rejects.toThrow('No complete');
    expect(createClient).not.toHaveBeenCalled();
  });

  it('does not report a server as removed that the account does not have', async () => {
    client.getServer.mockRejectedValueOnce(new CloudProviderError('not_found', 'gone'));
    client.deleteServer.mockResolvedValue(undefined);

    await expect(module().deprovision!('id-1')).rejects.toThrow('was not found in this account');
    expect(client.deleteServer).toHaveBeenCalledWith('id-1');

    client.getServer.mockResolvedValueOnce({ serverId: 'id-1' });
    await expect(module().deprovision!('id-1')).resolves.toBeUndefined();
  });

  it('names a server that a failed creation left behind', async () => {
    client.createServer.mockRejectedValueOnce(
      new CloudProviderError('timeout', 'late. Not removed: x', undefined, 'srv-9'),
    );

    await expect(
      module().provision!({ name: 'n', location: 'fra', serverType: 't', userData: '' } as never),
    ).rejects.toMatchObject({ leftoverServerId: 'srv-9' });
  });

  it('turns provider errors into client errors', async () => {
    client.getServer.mockRejectedValue(new CloudProviderError('not_found', 'gone'));

    await expect(module().getServerInfo!('id-1')).rejects.toEqual(new BadRequestException('Server id-1 not found'));
  });

  it('reads catalogs once and only with complete credentials', async () => {
    client.listServerTypes.mockResolvedValue([{ id: 'a' }]);
    const vultr = module();

    await vultr.getServerTypes!({}, { region: 'fra' });
    await vultr.getServerTypes!({}, { region: 'fra' });
    expect(client.listServerTypes).toHaveBeenCalledTimes(1);
    await vultr.getServerTypes!({}, { region: 'sgp' });
    expect(client.listServerTypes).toHaveBeenCalledTimes(2);

    delete process.env['VULTR_API_KEY'];
    await expect(module().getServerTypes!({})).rejects.toThrow('No complete Vultr credentials');
  });

  it('does not cache failed catalogs', async () => {
    client.listServerTypes.mockRejectedValueOnce(new CloudProviderError('unavailable', 'down'));
    client.listServerTypes.mockResolvedValue([]);
    const vultr = module();

    await expect(vultr.getServerTypes!({})).rejects.toThrow('down');
    await expect(vultr.getServerTypes!({})).resolves.toEqual([]);
  });

  it('maps credential checks', async () => {
    client.verifyCredentials.mockResolvedValueOnce('valid').mockResolvedValueOnce('read_only');

    await expect(module().verifyCredentials!({ values: { VULTR_API_KEY: 'k' } })).resolves.toEqual({ valid: true });
    await expect(module().verifyCredentials!({ values: { VULTR_API_KEY: 'k' } })).resolves.toEqual({
      valid: false,
      error: 'credentials_read_only',
    });
  });
});

describe('server provider metadata', () => {
  it.each([
    VULTR_PROVIDER_METADATA,
    LINODE_PROVIDER_METADATA,
    AWS_PROVIDER_METADATA,
    AZURE_PROVIDER_METADATA,
    DATAFOREST_PROVIDER_METADATA,
  ])('$displayName has the same capabilities as the existing server providers', (metadata) => {
    expect(metadata).toMatchObject({
      compatibilityGroup: 'host-cloud-init',
      supportsAddons: true,
      supportsServerTypeUpgrade: true,
      supportsRemoteUserData: true,
      supportsNodeAgent: true,
      supportsOsImageSelection: true,
      supportsCustomerCloudAccounts: true,
      hasRegionalCatalog: true,
    });
    expect(metadata.envDefaultFields?.length).toBeGreaterThan(0);

    const region = (metadata.configSchema['properties'] as Record<string, { enum?: string[] }>)['region'];

    expect(region.enum).toContain(metadata.defaultRegion);
  });

  it('names providers without a suffix', () => {
    expect(
      [
        VULTR_PROVIDER_METADATA,
        LINODE_PROVIDER_METADATA,
        AWS_PROVIDER_METADATA,
        AZURE_PROVIDER_METADATA,
        DATAFOREST_PROVIDER_METADATA,
      ].map((p) => p.displayName),
    ).toEqual(['Vultr', 'Akamai (Linode)', 'AWS', 'Azure', 'dataforest']);
  });

  it('offers no smaller server types where the provider cannot shrink servers', () => {
    expect(VULTR_PROVIDER_METADATA.supportsServerTypeDowngrade).toBe(false);
    expect(DATAFOREST_PROVIDER_METADATA.supportsServerTypeDowngrade).toBe(false);
    expect(LINODE_PROVIDER_METADATA.supportsServerTypeDowngrade).toBe(true);
  });
});
