import { gzipSync } from 'node:zlib';

import { type CloudProvider, CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';

import { ProvisioningProviderFactory } from '../provisioning-provider.factory';

import { CloudServerProvider } from './cloud-server.provider';
import { buildAgentManagerUserData } from './provisioning-user-data';

const AWS_KEYS = ['AWS_PROVISIONING_ACCESS_KEY_ID', 'AWS_PROVISIONING_SECRET_ACCESS_KEY'];
const definitionOf = (key: string, credentials: string[], image?: string) => ({
  key,
  displayName: key.toUpperCase(),
  provider: {
    credentials: credentials.map((name) => ({ key: name, name, label: name, secret: true })),
    defaults: { location: 'default-location', serverType: 't', image },
  } as unknown as CloudProvider,
});

describe('CloudServerProvider', () => {
  const saved = { ...process.env };
  const client = {
    createServer: jest.fn(),
    getServer: jest.fn(),
    deleteServer: jest.fn(),
    listServerTypes: jest.fn(),
  };
  const createClient = jest.fn((..._args: unknown[]) => client);
  const aws = definitionOf('aws', AWS_KEYS);
  // Only the test of the time limit runs into it: on a busy machine even a few steps take longer than a short limit.
  const provider = (readyMs = 60_000) =>
    new CloudServerProvider(aws, {} as never, { createClient: createClient as never, pollMs: 1, readyMs });

  beforeEach(() => {
    jest.resetAllMocks();
    createClient.mockReturnValue(client);
    AWS_KEYS.forEach((key) => (process.env[key] = `value-${key}`));
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('is offered only with a complete credential set', async () => {
    const factory = new ProvisioningProviderFactory();

    delete process.env['HETZNER_API_TOKEN'];
    factory.registerProvider(provider());
    factory.registerProvider(new CloudServerProvider(definitionOf('hetzner', ['HETZNER_API_TOKEN']), {} as never));

    expect(factory.getConfiguredProviders().map((entry) => entry.getType())).toEqual(['aws']);
    delete process.env['AWS_PROVISIONING_SECRET_ACCESS_KEY'];
    expect(factory.getConfiguredProviders()).toEqual([]);
    expect(factory.isProviderConfigured('aws')).toBe(false);
    // Existing servers stay manageable once credentials are back.
    expect(factory.hasProvider('aws')).toBe(true);
    await expect(provider().getServerTypes()).rejects.toThrow('credentials are not configured');
    expect(createClient).not.toHaveBeenCalled();
  });

  it('waits for the address and returns the manager endpoint', async () => {
    client.createServer.mockResolvedValue({ serverId: 'srv-1' });
    client.getServer
      .mockResolvedValueOnce({ serverId: 'srv-1', name: 'n', status: 'initializing', publicIp: '' })
      .mockResolvedValue({
        serverId: 'srv-1',
        name: 'n',
        status: 'running',
        publicIp: '192.0.2.4',
        region: 'eu-west-1',
      });

    const result = await provider().provisionServer({
      name: 'n',
      serverType: 't3.small',
      location: 'eu-west-1',
      userData: Buffer.from('echo configured').toString('base64'),
    });

    expect(result).toMatchObject({ endpoint: 'https://192.0.2.4:3000', metadata: { region: 'eu-west-1' } });
    expect(client.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'eu-west-1', userData: expect.stringContaining('echo configured') }),
    );
    expect(client.deleteServer).not.toHaveBeenCalled();
  });

  it('removes a server that never becomes ready', async () => {
    client.createServer.mockResolvedValue({ serverId: 'srv-1' });
    client.getServer.mockResolvedValue({ serverId: 'srv-1', name: 'n', status: 'starting', publicIp: '' });
    client.deleteServer.mockResolvedValue(undefined);

    await expect(
      provider(20).provisionServer({ name: 'n', serverType: 't3.small', userData: 'ZWNobw==' }),
    ).rejects.toThrow('did not become ready');
    expect(client.deleteServer).toHaveBeenCalledWith('srv-1');
  });

  it('offers dataforest with a token and a project', () => {
    const dataforest = definitionOf('dataforest', ['DATAFOREST_API_TOKEN', 'DATAFOREST_PROJECT_ID']);
    const factory = new ProvisioningProviderFactory();

    delete process.env['DATAFOREST_PROJECT_ID'];
    process.env['DATAFOREST_API_TOKEN'] = 'token';
    factory.registerProvider(new CloudServerProvider(dataforest, {} as never, { createClient: createClient as never }));
    expect(factory.isProviderConfigured('dataforest')).toBe(false);

    process.env['DATAFOREST_PROJECT_ID'] = 'project';
    expect(factory.isProviderConfigured('dataforest')).toBe(true);
  });

  it('uses the image and the location of the provider, and Ubuntu without an image', async () => {
    client.createServer.mockRejectedValue(new CloudProviderError('capacity', 'no capacity'));
    process.env['DATAFOREST_API_TOKEN'] = 'value';

    for (const [named, image] of [
      ['debian-13', 'debian-13'],
      [undefined, 'ubuntu-24.04'],
    ]) {
      const definition = definitionOf('dataforest', ['DATAFOREST_API_TOKEN'], named);
      const options = { createClient: createClient as never, pollMs: 1 };

      await expect(
        new CloudServerProvider(definition, {} as never, options).provisionServer({
          name: 'n',
          serverType: 't',
          userData: 'ZWNobw==',
        }),
      ).rejects.toThrow('no capacity');
      expect(createClient).toHaveBeenLastCalledWith(
        definition.provider,
        { DATAFOREST_API_TOKEN: 'value' },
        { warn: expect.any(Function) },
      );
      expect(client.createServer).toHaveBeenLastCalledWith(
        expect.objectContaining({ image, region: 'default-location' }),
      );
    }
  });

  it('reports provider errors without internals', async () => {
    client.listServerTypes.mockRejectedValue(new CloudProviderError('forbidden', 'AWS refused the request'));

    await expect(provider().getServerTypes({ location: 'eu-west-1' })).rejects.toThrow(
      'Failed to fetch server types: AWS refused the request',
    );
    expect(client.listServerTypes).toHaveBeenCalledWith({ region: 'eu-west-1' });
  });

  it('keeps the compressed bootstrap script within the AWS user data limit', () => {
    const script = buildAgentManagerUserData('echo agenstra-additional-user-data');

    expect(gzipSync(script).length).toBeLessThan(16 * 1024 - 6 * 1024);
  });
});
