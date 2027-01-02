import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';
import { type CloudProvider, CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';
import { BadRequestException } from '@nestjs/common';

import { buildCloudProviderMetadata } from './cloud-provider.metadata';
import { createCloudProviderModule } from './cloud-provider.module-factory';

const VULTR = {
  client: class {},
  credentials: [{ key: 'VULTR_API_KEY', name: 'apiKey', label: 'API key', secret: true }],
  currency: 'USD',
  defaults: { location: 'fra', serverType: 'vc2-1c-1gb' },
  locations: { fra: 'Frankfurt', sgp: 'Singapore' },
  planSettings: { groupId: { input: 'securityGroupId', type: 'string', description: 'Group', perAccount: true } },
} as unknown as CloudProvider;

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
    changeServerType: jest.fn(),
  };
  const createClient = jest.fn((..._args: unknown[]) => client);
  const redisCache = { getJson: jest.fn(), setJson: jest.fn(), get: jest.fn(), set: jest.fn(), getOrSet: jest.fn() };
  const saved = process.env['VULTR_API_KEY'];
  const module = () =>
    createCloudProviderModule({
      providerId: 'vultr',
      displayName: 'Vultr',
      provider: VULTR,
      redisCache: redisCache as never,
      createClient: createClient as never,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    registerProviderEnvDefaultFields('vultr', buildCloudProviderMetadata('vultr', 'Vultr', VULTR).envDefaultFields);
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
        groupId: 'g1',
        subnetId: 'of-another-provider',
      } as never,
      { strict: true, apiToken: 'customer', values: { VULTR_API_KEY: 'customer' } },
    );

    expect(createClient).toHaveBeenCalledWith(VULTR, { VULTR_API_KEY: 'customer' }, { warn: expect.any(Function) });
    expect(client.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'fra', image: 'debian-13', userData: '#cloud-config', securityGroupId: 'g1' }),
    );
    expect(client.createServer).toHaveBeenCalledWith(expect.not.objectContaining({ subnetId: expect.anything() }));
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

  describe('of a cloud with its own rules', () => {
    const haltGuest = jest.fn();
    const special = (over: Partial<CloudProvider>) =>
      createCloudProviderModule({
        providerId: 'vultr',
        displayName: 'Vultr',
        provider: { ...VULTR, ...over },
        redisCache: redisCache as never,
        haltGuest,
        createClient: createClient as never,
      });
    const server = { serverId: '1', name: 'web', status: 'running', publicIp: '1.2.3.4', region: 'fra' };

    it('keeps the facts that the cloud knows about a server', async () => {
      client.getServer.mockResolvedValueOnce({ ...server, metadata: { osImage: 'debian-13' } });
      await expect(module().getServerInfo!('1', {})).resolves.toMatchObject({ metadata: { osImage: 'debian-13' } });

      client.getServer.mockResolvedValueOnce({ ...server, region: undefined });
      await expect(module().getServerInfo!('1', {})).resolves.toMatchObject({ metadata: {} });
    });

    it('lets the client switch a server off from inside when there is a key', async () => {
      await special({}).changeServerType!('1', 'big', { sshPrivateKey: 'key' });
      await client.changeServerType.mock.calls[0][2].haltGuest('1.2.3.4');
      expect(haltGuest).toHaveBeenCalledWith('1.2.3.4', 'key');

      await special({}).changeServerType!('1', 'big');
      expect(client.changeServerType).toHaveBeenLastCalledWith('1', 'big', {});
    });

    it.each([
      ['nothing', async () => [], true],
      ['a failure', () => Promise.reject(new CloudProviderError('unavailable', 'down')), true],
      ['rejected credentials', () => Promise.reject(new CloudProviderError('credentials', 'no')), false],
    ])('offers the known images after %s', async (_case, listOsImages, isCached) => {
      client.listOsImages.mockImplementationOnce(listOsImages as never);
      redisCache.getJson.mockResolvedValueOnce(null);

      await expect(
        special({ fallbackImages: { ids: ['ubuntu-26.04', '?'], architectures: ['x86'] } }).getOsImages!({}),
      ).resolves.toEqual([
        expect.objectContaining({ id: 'ubuntu-26.04', providerImage: 'ubuntu-26.04', architectures: ['x86'] }),
      ]);
      expect(redisCache.setJson).toHaveBeenCalledTimes(isCached ? 1 : 0);
    });

    it('reports the failure when no images are known', async () => {
      client.listOsImages.mockRejectedValueOnce(new CloudProviderError('unavailable', 'down'));
      redisCache.getJson.mockResolvedValueOnce(null);

      await expect(module().getOsImages!({})).rejects.toThrow('Failed to fetch OS images: down');
    });
  });
});

describe('buildCloudProviderMetadata', () => {
  const metadata = buildCloudProviderMetadata('vultr', 'Vultr', VULTR);

  it('offers everything that server providers can do', () => {
    expect(metadata).toMatchObject({
      compatibilityGroup: 'host-cloud-init',
      defaultRegion: 'fra',
      defaultServerType: 'vc2-1c-1gb',
      supportsAddons: true,
      supportsServerTypeUpgrade: true,
      supportsServerTypeDowngrade: true,
      supportsRemoteUserData: true,
      supportsNodeAgent: true,
      supportsOsImageSelection: true,
      supportsCustomerCloudAccounts: true,
      hasRegionalCatalog: true,
      accountScopedConfigKeys: ['groupId'],
    });
    expect(metadata.envDefaultFields).toEqual([
      { envKey: 'VULTR_API_KEY', label: 'API key', sensitive: true, type: 'string', required: true },
    ]);
    expect(metadata.configSchema['properties']).toMatchObject({
      region: { enum: ['fra', 'sgp'] },
      groupId: { type: 'string', description: 'Group' },
    });
  });

  it('offers no smaller server types where the provider cannot shrink servers', () => {
    expect(buildCloudProviderMetadata('vultr', 'Vultr', { ...VULTR, growsOnly: true })).toMatchObject({
      supportsServerTypeDowngrade: false,
    });
  });
});
