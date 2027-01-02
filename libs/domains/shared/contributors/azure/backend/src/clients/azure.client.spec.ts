import { createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';
import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { AZURE_PROVIDER } from '../contributions/azure.provider';
import { AZURE_TEST_ID, fakeAzure } from '../testing/azure.testing';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';

afterEach(() => jest.restoreAllMocks());

describe('AzureClient', () => {
  const credentials = {
    AZURE_PROVISIONING_TENANT_ID: AZURE_TEST_ID,
    AZURE_PROVISIONING_CLIENT_ID: AZURE_TEST_ID,
    AZURE_PROVISIONING_CLIENT_SECRET: 'azure-secret-value',
    AZURE_PROVISIONING_SUBSCRIPTION_ID: AZURE_TEST_ID,
  };
  const client = createCloudProviderClient(AZURE_PROVIDER, credentials, { pollIntervalMs: 1 });
  const serverId = 'srv-web-0123456789:web';
  const input = {
    name: 'web',
    region: 'westeurope',
    serverType: 'Standard_B2s',
    image: 'ubuntu-24.04',
    userData: '#!/bin/bash',
    sshPublicKey: KEY,
  };

  it('creates a resource group per server and follows operations', async () => {
    let polls = 0;
    const requests = fakeAzure((_method, url) => {
      if (url.endsWith('/operations/1')) return { data: { status: ++polls < 2 ? 'InProgress' : 'Succeeded' } };

      return url.includes('/virtualMachines/')
        ? {
            status: 201,
            headers: { 'azure-asyncoperation': 'https://management.azure.com/operations/1?api-version=1' },
          }
        : { status: 201 };
    });
    const result = await client.createServer(input);
    const vm = requests.find((request) => request.url.endsWith('/virtualMachines/web'))?.config.data as any;

    expect(result.serverId).toMatch(/^srv-web-[0-9a-f]{10}:web$/);
    expect(polls).toBe(2);
    expect(vm.properties.storageProfile.imageReference).toEqual({
      publisher: 'Canonical',
      offer: 'ubuntu-24_04-lts',
      sku: 'server',
      version: 'latest',
    });
    expect(vm.properties.osProfile.linuxConfiguration.ssh.publicKeys[0].keyData).toMatch(/^ssh-rsa AAAAB3NzaC1yc2E/);
    expect(vm.properties.osProfile.linuxConfiguration.ssh.publicKeys[0].keyData).not.toContain(KEY);
    expect(Buffer.from(vm.properties.osProfile.customData, 'base64').toString()).toContain(KEY);
  });

  it('removes the resource group when the machine cannot be created', async () => {
    const requests = fakeAzure((_method, url) =>
      url.includes('/virtualMachines/')
        ? { status: 409, data: { error: { code: 'SkuNotAvailable', message: 'no capacity' } } }
        : {},
    );

    await expect(client.createServer(input)).rejects.toMatchObject({ code: 'capacity' });
    expect(requests[requests.length - 1]).toMatchObject({ method: 'DELETE' });
    expect(requests[requests.length - 1].url).toMatch(/\/resourcegroups\/srv-web-[0-9a-f]{10}$/);
  });

  it('announces the server first and names it when the cleanup fails too', async () => {
    const announced: string[] = [];

    fakeAzure((method, url) => {
      if (method === 'DELETE') return { status: 500, data: {} };

      return url.includes('/virtualMachines/') ? { status: 409, data: { error: { code: 'QuotaExceeded' } } } : {};
    });

    const error = await client
      .createServer({ ...input, onServerId: async (id) => void announced.push(id) })
      .catch((failure) => failure);

    expect(announced).toEqual([expect.stringMatching(/^srv-web-[0-9a-f]{10}:web$/)]);
    expect(error.leftoverServerId).toBe(announced[0]);
    expect(error.message).toContain('Not removed: resource group srv-web-');
  });

  it('never sends the token to another host', async () => {
    const requests = fakeAzure(() => ({ status: 202, headers: { location: 'https://evil.example/x' } }));

    await expect(client.startServer(serverId)).rejects.toThrow('unexpected operation address');
    expect(requests.some((request) => request.url.includes('evil.example'))).toBe(false);
  });

  it('accepts deleting a missing group', async () => {
    fakeAzure(() => ({ status: 404, data: { error: { code: 'ResourceGroupNotFound' } } }));
    await expect(client.deleteServer(serverId)).resolves.toBeUndefined();
  });

  it.each([
    ['PowerState/running', 'running'],
    ['PowerState/deallocated', 'off'],
    ['PowerState/stopped', 'off'],
    ['PowerState/deallocating', 'stopping'],
  ])('maps %s', async (code, status) => {
    fakeAzure((_method, url) =>
      url.endsWith('/publicIPAddresses/address')
        ? { data: { properties: { ipAddress: '20.1.2.3' } } }
        : {
            data: {
              name: 'web',
              properties: { instanceView: { statuses: [{ code: 'ProvisioningState/x' }, { code }] } },
            },
          },
    );
    await expect(client.getServer(serverId)).resolves.toMatchObject({ status, publicIp: '20.1.2.3' });
  });

  it('keeps the old size when the change fails', async () => {
    const sizes: string[] = [];

    fakeAzure((method, _url, config) => {
      if (method === 'PATCH') {
        const size = (config.data as any).properties.hardwareProfile.vmSize as string;

        sizes.push(size);

        return size === 'Standard_B2s' && sizes.length === 1 ? { status: 409, data: { error: { code: 'X' } } } : {};
      }

      return {
        data: {
          location: 'westeurope',
          properties: {
            hardwareProfile: { vmSize: 'Standard_Old' },
            instanceView: { statuses: [{ code: 'PowerState/running' }] },
          },
        },
      };
    });

    await expect(client.changeServerType(serverId, 'Standard_B2s')).rejects.toMatchObject({ code: 'conflict' });
    expect(sizes).toEqual(['Standard_B2s', 'Standard_Old']);
  });

  it('checks permissions and hides the secret', async () => {
    const withActions = (actions: string[], notActions: string[] = []) =>
      fakeAzure((_method, url) => (url.endsWith('/permissions') ? { data: { value: [{ actions, notActions }] } } : {}));

    withActions(['*']);
    await expect(client.verifyCredentials()).resolves.toBe('valid');
    withActions(['*/read']);
    await expect(client.verifyCredentials()).resolves.toBe('read_only');
    withActions(['*'], ['Microsoft.Compute/*']);
    await expect(client.verifyCredentials()).resolves.toBe('read_only');

    const other = createCloudProviderClient(AZURE_PROVIDER, credentials);

    fakeHttp(() => ({ status: 401, data: { error: 'invalid_client', error_description: 'azure-secret-value' } }));
    await expect(other.verifyCredentials()).resolves.toBe('rejected');
    await expect(other.getServer(serverId)).rejects.not.toThrow('azure-secret-value');
  });

  it('rejects malformed ids and foreign security groups', async () => {
    const requests = fakeAzure(() => ({}));

    expect(() =>
      createCloudProviderClient(AZURE_PROVIDER, { ...credentials, AZURE_PROVISIONING_TENANT_ID: '../evil' }),
    ).toThrow('Invalid Azure tenant ID');
    await expect(client.deleteServer('production:web')).rejects.toThrow('Invalid server id');
    await expect(client.deleteServer('srv-a/../b:web')).rejects.toThrow('Invalid server id');
    await expect(
      client.createServer({
        ...input,
        securityGroupId:
          '/subscriptions/99999999-2222-3333-4444-555555555555/resourceGroups/a/providers/Microsoft.Network/networkSecurityGroups/b',
      }),
    ).rejects.toThrow('another subscription');
    expect(requests).toHaveLength(0);
  });

  it('uses an existing security group and creates none', async () => {
    const group = `/subscriptions/${AZURE_TEST_ID}/resourceGroups/a/providers/Microsoft.Network/networkSecurityGroups/b`;
    const requests = fakeAzure(() => ({}));

    await client.createServer({ ...input, securityGroupId: group });

    const body = requests.find(({ url }) => url.endsWith('/networkInterfaces/interface'))?.config.data;

    expect(body.properties.networkSecurityGroup).toEqual({ id: group });
    expect(requests.some(({ url }) => url.endsWith('/networkSecurityGroups/firewall'))).toBe(false);
  });

  it('deallocates a stopped server, so it is no longer billed', async () => {
    const requests = fakeAzure(() => ({}));

    await client.stopServer(serverId);
    await client.restartServer(serverId);
    expect(
      requests.filter(({ url }) => url.includes('/virtualMachines/')).map(({ url }) => url.split('/').pop()),
    ).toEqual(['deallocate', 'restart']);
  });

  it('does not change to another processor architecture', async () => {
    const requests = fakeAzure(() => ({
      data: { location: 'westeurope', properties: { hardwareProfile: { vmSize: 'Standard_B2s' } } },
    }));

    await expect(client.changeServerType(serverId, 'Standard_B2ps_v2')).rejects.toThrow('processor architecture');
    await expect(client.changeServerType(serverId, 'Standard_Unknown')).rejects.toMatchObject({ code: 'capacity' });
    expect(requests.every(({ method, url }) => method === 'GET' || url.endsWith('/token'))).toBe(true);
  });

  it.each([
    [60, 'PT5M', 300],
    [1800, 'PT1H', 3600],
    [7200, 'P1D', 86400],
  ])('asks for metrics in steps that Azure knows (%i s)', async (stepSeconds, interval, seconds) => {
    const time = '2026-12-20T10:00:00Z';
    const requests = fakeAzure(() => ({
      data: {
        value: [
          { name: { value: 'Percentage CPU' }, timeseries: [{ data: [{ timeStamp: time, average: 7 }] }] },
          {
            name: { value: 'Network In Total' },
            timeseries: [{ data: [{ timeStamp: time, total: seconds * 5 }, { timeStamp: time }] }],
          },
        ],
      },
    }));
    const charts = await client.getMetrics(serverId, {
      from: new Date('2026-12-20T00:00:00Z'),
      to: new Date('2026-12-21T00:00:00Z'),
      stepSeconds,
    });

    expect(requests[requests.length - 1].config.params).toMatchObject({
      interval,
      timespan: '2026-12-20T00:00:00.000Z/2026-12-21T00:00:00.000Z',
    });
    expect(charts.map(({ key, series }) => [key, series.map(({ points }) => points)])).toEqual([
      ['cpu', [[[Date.parse(time), 7]]]],
      ['network-bandwidth', [[[Date.parse(time), 5]]]],
    ]);
  });

  it('passes the catalog on', async () => {
    fakeAzure(() => ({ data: { value: [] } }));

    await expect(client.listLocations()).resolves.toEqual([]);
    await expect(client.listServerTypes()).resolves.toHaveLength(2);
    await expect(client.listOsImages()).resolves.toHaveLength(4);
    await expect(client.checkAvailability('westeurope', 'Standard_B2s')).resolves.toEqual({ isAvailable: true });
  });
});
