import { AZURE_TEST_CREDENTIALS, fakeAzure } from '../testing/azure.testing';

import { AzureApiClient } from './azure-api.client';
import { AzureResourcesClient } from './azure-resources.client';

afterEach(() => jest.restoreAllMocks());

describe('AzureResourcesClient', () => {
  const resources = new AzureResourcesClient(new AzureApiClient(AZURE_TEST_CREDENTIALS, 1));
  const path = '/subscriptions/s/resourcegroups/srv-web-1';
  const group = { name: 'srv-web-1', path, region: 'westeurope' };
  const tagged = { location: 'westeurope', tags: { 'cloud-server': 'srv-web-1' } };
  /** Requests to the management API, without the sign-in. */
  const managed = (requests: ReturnType<typeof fakeAzure>) =>
    requests
      .filter(({ url }) => url.startsWith('https://management.azure.com'))
      .map(({ method, url, config }) => ({
        method,
        path: url.replace(`https://management.azure.com${path}`, ''),
        data: config.data,
      }));

  it('creates the tagged resource group in the region', async () => {
    const requests = fakeAzure();

    await resources.createGroup(group);
    expect(managed(requests)).toEqual([{ method: 'PUT', path: '', data: tagged }]);
  });

  it('opens the security group for all inbound traffic', async () => {
    const requests = fakeAzure();
    const id = await resources.createSecurityGroup(group);
    const [request] = managed(requests);

    expect(id).toBe(`${path}/providers/Microsoft.Network/networkSecurityGroups/firewall`);
    expect(request.data).toMatchObject(tagged);
    expect(request.data.properties.securityRules).toEqual([
      {
        name: 'allow-all-inbound',
        properties: expect.objectContaining({ direction: 'Inbound', access: 'Allow', destinationPortRange: '*' }),
      },
    ]);
  });

  it('creates network and static address before the interface that connects them', async () => {
    const requests = fakeAzure();
    const id = await resources.createNetwork(group, 'group-id');
    const sent = managed(requests);
    const network = `${path}/providers/Microsoft.Network`;

    expect(id).toBe(`${network}/networkInterfaces/interface`);
    expect(sent.map((request) => request.path.split('/').pop())).toEqual(['network', 'address', 'interface']);
    expect(sent[1].data).toMatchObject({
      sku: { name: 'Standard' },
      properties: { publicIPAllocationMethod: 'Static' },
    });
    expect(sent[2].data.properties).toEqual({
      networkSecurityGroup: { id: 'group-id' },
      ipConfigurations: [
        {
          name: 'primary',
          properties: {
            subnet: { id: `${network}/virtualNetworks/network/subnets/default` },
            publicIPAddress: { id: `${network}/publicIPAddresses/address` },
          },
        },
      ],
    });
  });

  it.each([
    [10, 30],
    [64, 64],
  ])('creates the machine with a disk of at least 30 GB (%i)', async (diskSizeGb, expected) => {
    const requests = fakeAzure();
    const image = { publisher: 'Debian', offer: 'debian-13', sku: '13-gen2', version: 'latest' };

    await resources.createMachine(group, {
      name: 'web',
      serverType: 'Standard_B2s',
      image,
      interfaceId: 'interface-id',
      diskSizeGb,
      userData: 'dXNlcg==',
    });

    const [request] = managed(requests);

    expect(request.path).toBe('/providers/Microsoft.Compute/virtualMachines/web');
    expect(request.data).toMatchObject({
      ...tagged,
      properties: {
        hardwareProfile: { vmSize: 'Standard_B2s' },
        storageProfile: { imageReference: image, osDisk: { diskSizeGB: expected, deleteOption: 'Delete' } },
        osProfile: {
          computerName: 'web',
          customData: 'dXNlcg==',
          linuxConfiguration: { disablePasswordAuthentication: true },
        },
        networkProfile: {
          networkInterfaces: [{ id: 'interface-id', properties: { deleteOption: 'Delete' } }],
        },
      },
    });
  });

  it('starts a removal without waiting for its end', async () => {
    const requests = fakeAzure(() => ({
      status: 202,
      headers: { location: 'https://management.azure.com/operations/1' },
    }));

    await resources.startRemoval(path);
    expect(managed(requests)).toHaveLength(1);
  });

  it('accepts removing a missing group, but reports other errors', async () => {
    fakeAzure(() => ({ status: 404, data: { error: { code: 'ResourceGroupNotFound' } } }));
    await expect(resources.removeGroup(path)).resolves.toBeUndefined();
    fakeAzure(() => ({ status: 409, data: { error: { code: 'ScopeLocked' } } }));
    await expect(resources.removeGroup(path)).rejects.toMatchObject({ providerCode: 'ScopeLocked' });
  });

  it('reads the machine with its power state', async () => {
    const requests = fakeAzure(() => ({ data: { name: 'web' } }));

    await expect(resources.fetchMachine('/vm')).resolves.toEqual({ name: 'web' });
    expect(requests[requests.length - 1].config.params).toMatchObject({ $expand: 'instanceView' });
  });

  it('reads the addresses, which can be missing at first', async () => {
    fakeAzure((_method, url) => ({
      data: url.endsWith('/address')
        ? { properties: { ipAddress: '203.0.113.5' } }
        : { properties: { ipConfigurations: [{ properties: { privateIPAddress: '10.0.0.4' } }] } },
    }));
    await expect(resources.fetchAddresses(path)).resolves.toEqual({ publicIp: '203.0.113.5', privateIp: '10.0.0.4' });
    fakeAzure();
    await expect(resources.fetchAddresses(path)).resolves.toEqual({ publicIp: undefined, privateIp: undefined });
  });
});
