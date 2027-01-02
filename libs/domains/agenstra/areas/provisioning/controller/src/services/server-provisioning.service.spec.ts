import type { NewServer } from '@agenstra/provisioning-api';
import { UserRole } from '@forepath/identity/backend';
import { Logger } from '@nestjs/common';

import { SERVER } from '../testing/provisioning-provider.testing';
import { ProvisioningServicesFixture } from '../testing/provisioning-services.testing';

const SECRETS = {
  apiKey: 'secret-api-key',
  gitToken: 'secret-git-token',
  gitPassword: 'secret-git-password',
  gitPrivateKey: 'secret-git-key',
  oidcClientSecret: 'secret-oidc-client',
};
const ORDER: NewServer = {
  providerType: 'acme',
  serverType: 't',
  name: 'server',
  location: 'x1',
  authenticationType: 'api_key',
  gitRepositoryUrl: 'https://git.test/r.git',
  ...SECRETS,
};
const CALLER = { userId: 'u1', userRole: UserRole.USER, isApiKeyAuth: false };

describe('ServerProvisioningService', () => {
  const messages: string[] = [];
  let parts: ProvisioningServicesFixture;

  beforeEach(() => {
    messages.length = 0;

    for (const level of ['log', 'warn', 'error', 'debug'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
        messages.push(JSON.stringify(args));
      });
    }

    parts = new ProvisioningServicesFixture();
  });

  afterEach(() => jest.restoreAllMocks());

  it('orders the server, and then saves the workspace and who it belongs to', async () => {
    await expect(parts.provisioning.provision(ORDER, CALLER)).resolves.toEqual({
      id: 'w1',
      name: 'server',
      apiKey: SECRETS.apiKey,
      isAutoProvisioned: true,
      providerType: 'acme',
      serverId: 's1',
      serverName: 'server',
      publicIp: SERVER.publicIp,
      privateIp: SERVER.privateIp,
      serverStatus: 'running',
    });
    expect(parts.steps).toEqual(['server', 'workspace', 'reference', 'announced', 'consoles informed']);
    expect(parts.provider.provisionServer).toHaveBeenCalledWith({
      serverType: 't',
      name: 'server',
      description: undefined,
      location: 'x1',
      userData: expect.any(String),
      notify: parts.notify,
    });
    expect(parts.workspaces.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Provisioned via acme',
        endpoint: SERVER.endpoint,
        authenticationType: 'api_key',
        apiKey: SECRETS.apiKey,
      }),
      CALLER,
    );
    expect(parts.references.create).toHaveBeenCalledWith({
      clientId: 'w1',
      providerType: 'acme',
      serverId: 's1',
      serverName: 'server',
      publicIp: SERVER.publicIp,
      privateIp: SERVER.privateIp,
      providerMetadata: '{"region":"x1"}',
    });
    expect(parts.listeners.announceCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), 'u1');
    expect(parts.workspaces.announceChange).toHaveBeenCalledWith('w1');
  });

  it('creates an API key if the order has none, and hands the same to both sides', async () => {
    await parts.provisioning.provision({ ...ORDER, apiKey: undefined }, CALLER);

    const { apiKey } = parts.workspaces.create.mock.calls[0][0];
    const { userData = '' } = parts.provider.provisionServer.mock.calls[0][0];

    expect(apiKey).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(Buffer.from(userData, 'base64').toString()).toContain(`STATIC_API_KEY: "${apiKey}"`);
  });

  it('only gives the credentials of an OIDC client to the workspace', async () => {
    const order = { ...ORDER, authenticationType: 'oidc', oidcClientId: 'client', oidcIssuer: 'https://idp.test' };

    await parts.provisioning.provision(order, CALLER);

    const { userData = '' } = parts.provider.provisionServer.mock.calls[0][0];

    expect(Buffer.from(userData, 'base64').toString()).not.toContain(SECRETS.oidcClientSecret);
    expect(parts.workspaces.create).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: undefined,
        oidcClientId: 'client',
        oidcClientSecret: SECRETS.oidcClientSecret,
      }),
      CALLER,
    );
  });

  it('keeps secrets out of the messages, and out of the answer apart from the new API key', async () => {
    const { apiKey, ...answer } = (await parts.provisioning.provision(ORDER, CALLER)) as unknown as { apiKey: string };

    expect(apiKey).toBe(SECRETS.apiKey);

    for (const secret of Object.values(SECRETS)) {
      expect(JSON.stringify(answer)).not.toContain(secret);
      expect(messages.join()).not.toContain(secret);
    }
  });

  it('orders nothing when the order is not complete or the provider cannot be used', async () => {
    const orders = [
      { ...ORDER, providerType: 'other' },
      { ...ORDER, authenticationType: 'oidc' },
    ];

    await expect(parts.provisioning.provision(orders[0], CALLER)).rejects.toThrow(
      "Provider type 'other' is not available. Available types: acme",
    );
    await expect(parts.provisioning.provision(orders[1], CALLER)).rejects.toThrow('OIDC client ID and secret');
    expect(parts.steps).toEqual([]);
  });

  it('creates nothing without a server', async () => {
    parts.provider.provisionServer.mockRejectedValue(new Error('no capacity'));

    await expect(parts.provisioning.provision(ORDER, CALLER)).rejects.toThrow('no capacity');
    expect(parts.steps).toEqual([]);
  });

  it('keeps the server when the workspace cannot be created', async () => {
    parts.workspaces.create.mockRejectedValue(new Error('name taken'));

    await expect(parts.provisioning.provision(ORDER, CALLER)).rejects.toThrow('name taken');
    expect(parts.steps).toEqual(['server']);
  });

  it('keeps the server and the workspace when the reference cannot be saved', async () => {
    parts.references.create.mockRejectedValue(new Error('database'));

    await expect(parts.provisioning.provision(ORDER, CALLER)).rejects.toThrow('database');
    expect(parts.steps).toEqual(['server', 'workspace']);
  });
});
