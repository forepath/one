import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import { EC2Client } from '@aws-sdk/client-ec2';
import { PricingClient } from '@aws-sdk/client-pricing';

import { compactUserData, encodeUserData } from './cloud-input.utils';
import { createCloudProviderClient } from './cloud-provider.factory';
import { clearPublicPriceCache } from './public-price-cache';
import { fakeHttp } from './testing.spec-utils';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const GUID = '11111111-2222-3333-4444-555555555555';

type Command = { constructor: { name: string }; input: Record<string, never> };

function fakeAws(handlers: Record<string, (input: any) => unknown>) {
  const calls: string[] = [];

  jest.spyOn(EC2Client.prototype, 'send').mockImplementation((async (command: Command) => {
    const name = command.constructor.name.replace(/Command$/, '');

    calls.push(name);

    return handlers[name]?.(command.input) ?? {};
  }) as never);

  return calls;
}

function awsError(name: string, status = 400, message = name) {
  return Object.assign(new Error(message), { name, $metadata: { httpStatusCode: status } });
}

beforeEach(() => clearPublicPriceCache());
afterEach(() => jest.restoreAllMocks());

describe('AwsClient', () => {
  const client = createCloudProviderClient(
    'aws',
    { AWS_PROVISIONING_ACCESS_KEY_ID: 'AKIAEXAMPLE', AWS_PROVISIONING_SECRET_ACCESS_KEY: 'aws-secret-value' },
    { pollIntervalMs: 1 },
  );
  const typeInfo = (id: string, architecture = 'x86_64') => ({
    InstanceType: id,
    VCpuInfo: { DefaultVCpus: 2 },
    MemoryInfo: { SizeInMiB: 1024 },
    ProcessorInfo: { SupportedArchitectures: [architecture] },
  });
  const input = {
    name: 'web',
    region: 'eu-central-1',
    serverType: 't3.micro',
    image: 'ubuntu-24.04',
    userData: '#!/bin/bash',
    sshPublicKey: KEY,
    diskSizeGb: 20,
  };
  let state = 'running';
  const world = (overrides: Record<string, (input: any) => unknown> = {}) => ({
    DescribeInstanceTypes: () => ({ InstanceTypes: [typeInfo('t3.micro')] }),
    DescribeImages: () => ({
      Images: [
        { ImageId: 'ami-old', Name: 'old', CreationDate: '2026-01-01', RootDeviceName: '/dev/sda1' },
        {
          ImageId: 'ami-new',
          Name: 'new',
          CreationDate: '2026-12-01',
          RootDeviceName: '/dev/sda1',
          BlockDeviceMappings: [{ DeviceName: '/dev/sda1', Ebs: { VolumeSize: 30 } }],
        },
      ],
    }),
    DescribeVpcs: () => ({ Vpcs: [{ VpcId: 'vpc-1' }] }),
    DescribeSubnets: () => ({
      Subnets: [
        { SubnetId: 'subnet-a', VpcId: 'vpc-1', AvailabilityZone: 'a' },
        { SubnetId: 'subnet-b', VpcId: 'vpc-1', AvailabilityZone: 'b' },
      ],
    }),
    DescribeInstanceTypeOfferings: () => ({ InstanceTypeOfferings: [{ Location: 'a' }, { Location: 'b' }] }),
    CreateSecurityGroup: () => ({ GroupId: 'sg-1' }),
    AllocateAddress: () => ({ AllocationId: 'eipalloc-1' }),
    CreateNetworkInterface: () => ({ NetworkInterface: { NetworkInterfaceId: 'eni-1' } }),
    RunInstances: () => ({ Instances: [{ InstanceId: 'i-0123456789abcdef0' }] }),
    DescribeInstances: () => ({
      Reservations: [
        { Instances: [{ InstanceId: 'i-0123456789abcdef0', InstanceType: 't3.micro', State: { Name: state } }] },
      ],
    }),
    TerminateInstances: () => {
      state = 'terminated';

      return {};
    },
    ...overrides,
  });

  beforeEach(() => {
    state = 'running';
  });

  it('attaches the address before boot and launches the newest image', async () => {
    let run: any;
    const calls = fakeAws(
      world({
        RunInstances: (value) => {
          run = value;

          return { Instances: [{ InstanceId: 'i-0123456789abcdef0' }] };
        },
      }),
    );
    const { serverId } = await client.createServer(input);

    expect(serverId).toMatch(/^eu-central-1:i-0123456789abcdef0:[0-9a-f]{10}$/);
    expect(calls.indexOf('AssociateAddress')).toBeLessThan(calls.indexOf('RunInstances'));
    expect(run).toMatchObject({
      ImageId: 'ami-new',
      MetadataOptions: { HttpTokens: 'required' },
      NetworkInterfaces: [{ DeviceIndex: 0, NetworkInterfaceId: 'eni-1' }],
      BlockDeviceMappings: [{ Ebs: { VolumeSize: 30, DeleteOnTermination: true } }],
    });
  });

  it('tries the next zone without capacity', async () => {
    let attempts = 0;
    const calls = fakeAws(
      world({
        RunInstances: () => {
          if (++attempts === 1) throw awsError('InsufficientInstanceCapacity', 500);

          return { Instances: [{ InstanceId: 'i-0123456789abcdef0' }] };
        },
      }),
    );

    await client.createServer(input);
    expect(calls.filter((name) => name === 'CreateNetworkInterface')).toHaveLength(2);
    expect(calls.filter((name) => name === 'DeleteNetworkInterface')).toHaveLength(1);
  });

  it('removes everything it created when the launch fails', async () => {
    const calls = fakeAws(
      world({
        RunInstances: () => {
          throw awsError('VcpuLimitExceeded');
        },
        DescribeInstances: () => ({}),
      }),
    );

    await expect(client.createServer(input)).rejects.toThrow('vCPU quota');
    expect(calls).toEqual(expect.arrayContaining(['DeleteNetworkInterface', 'ReleaseAddress', 'DeleteSecurityGroup']));
  });

  it('creates nothing when the user data is too large', async () => {
    const calls = fakeAws(world());
    const incompressible = randomBytes(24_000).toString('base64');

    await expect(client.createServer({ ...input, userData: incompressible })).rejects.toThrow('16384');
    expect(calls).toHaveLength(0);
  });

  it('sends a text message with a compressed part where the server only receives text', () => {
    const userData = `#!/bin/bash\n# Müller €\n${'echo line\n'.repeat(9_000)}`;
    const message = Buffer.from(encodeUserData(userData, KEY, 'Vultr', { raw: 65_536 }), 'base64').toString();
    const part = /Content-Transfer-Encoding: base64\n\n([A-Za-z0-9+/=]+)\n/.exec(message)?.[1] ?? '';
    const [marker, json] = gunzipSync(Buffer.from(part, 'base64')).toString().split('\n');
    const parts = JSON.parse(json) as { type: string; content: string }[];

    expect(message).toMatch(/^Content-Type: multipart\/mixed; boundary=/);
    expect(marker).toBe('#cloud-config-archive');
    expect(parts[0].content).toContain('disable_root: false');
    expect(parts[1]).toEqual({ type: 'text/x-shellscript', content: userData });
    expect(compactUserData('#!/bin/bash\n', 100)).toBe('#!/bin/bash\n');
    expect(compactUserData(userData, 32_768).length).toBeLessThan(2_000);
  });

  it('compresses user data above the limit, which cloud-init unpacks', () => {
    const userData = `#!/bin/bash\n${'echo line\n'.repeat(3_000)}`;
    const encoded = encodeUserData(userData, undefined, 'AWS', { raw: 16_384, binary: true });

    expect(gunzipSync(Buffer.from(encoded, 'base64')).toString()).toBe(userData);
    expect(
      Buffer.from(encodeUserData('small', undefined, 'AWS', { raw: 16_384, binary: true }), 'base64').toString(),
    ).toBe('small');
  });

  it('deletes tagged resources, waits for release and accepts missing ones', async () => {
    let releases = 0;
    const calls = fakeAws(
      world({
        DescribeSecurityGroups: () => ({ SecurityGroups: [{ GroupId: 'sg-1' }] }),
        DeleteSecurityGroup: () => {
          if (++releases < 3) throw awsError('DependencyViolation');

          throw awsError('InvalidGroup.NotFound');
        },
        DescribeAddresses: () => ({ Addresses: [{ AllocationId: 'eipalloc-1' }] }),
      }),
    );

    await client.deleteServer('eu-central-1:i-0123456789abcdef0:0123456789');
    expect(releases).toBe(3);
    expect(calls).toEqual(expect.arrayContaining(['TerminateInstances', 'ReleaseAddress']));
  });

  it('goes back to the old type when the new one cannot start', async () => {
    const types: string[] = [];
    let starts = 0;

    state = 'running';
    fakeAws(
      world({
        DescribeInstanceTypes: (value) => ({ InstanceTypes: [typeInfo(value.Filters[0].Values[0])] }),
        StopInstances: () => ((state = 'stopped'), {}),
        ModifyInstanceAttribute: (value) => (types.push(value.InstanceType.Value), {}),
        StartInstances: () => {
          if (++starts === 1) throw awsError('InsufficientInstanceCapacity', 500);

          state = 'running';

          return {};
        },
      }),
    );

    await expect(
      client.changeServerType('eu-central-1:i-0123456789abcdef0:0123456789', 't3.small'),
    ).rejects.toMatchObject({ code: 'capacity' });
    expect(types).toEqual(['t3.small', 't3.micro']);
    expect(state).toBe('running');
  });

  it('adds disk and address to the hourly price and leaves incomplete prices out', async () => {
    fakeAws({
      DescribeInstanceTypes: () => ({ InstanceTypes: [typeInfo('t3.micro'), typeInfo('t4g.nano', 'arm64')] }),
    });

    const priceItem = (attributes: object, unit: string, USD: string) =>
      JSON.stringify({
        product: { attributes },
        terms: { OnDemand: { a: { priceDimensions: { b: { unit, pricePerUnit: { USD } } } } } },
      });

    jest.spyOn(PricingClient.prototype, 'send').mockImplementation((async (command: Command) => {
      const filters = command.input['Filters'] as Array<{ Field: string; Value: string }>;

      return filters.some((filter) => filter.Value === 'Storage')
        ? { PriceList: [priceItem({}, 'GB-Mo', '0.10')] }
        : { PriceList: [priceItem({ instanceType: 't3.micro' }, 'Hrs', '0.012')] };
    }) as never);

    const types = await client.listServerTypes({ region: 'eu-central-1', diskSizeGb: 73 });

    // (0.012 + 0.005) x 730 + 73 x 0.10
    expect(types.find((type) => type.id === 't3.micro')).toMatchObject({ priceMonthly: 19.71, disk: 73 });
    expect(types.find((type) => type.id === 't4g.nano')).toMatchObject({ architecture: 'arm' });
    expect(types.find((type) => type.id === 't4g.nano')?.priceMonthly).toBeUndefined();
  });

  it('verifies permissions with a dry run and hides credentials', async () => {
    const check = async (name: string) => {
      fakeAws({
        CreateSecurityGroup: (value) => {
          expect(value.DryRun).toBe(true);
          throw awsError(name);
        },
      });

      return await client.verifyCredentials();
    };

    await expect(check('DryRunOperation')).resolves.toBe('valid');
    await expect(check('UnauthorizedOperation')).resolves.toBe('read_only');
    fakeAws({
      DescribeRegions: () => {
        throw awsError('AuthFailure', 401);
      },
    });
    await expect(client.verifyCredentials()).resolves.toBe('rejected');

    fakeAws({
      StartInstances: () => {
        throw awsError('Other', 400, 'bad key aws-secret-value of AKIAEXAMPLE');
      },
    });

    const error = await client.startServer('eu-central-1:i-0123456789abcdef0:0123456789').catch((e: Error) => e);

    expect((error as Error).message).not.toMatch(/aws-secret-value|AKIAEXAMPLE/);
  });

  it('rejects manipulated ids and regions', async () => {
    const calls = fakeAws({});

    await expect(client.deleteServer('evil.example/:i-0123456789abcdef0:0123456789')).rejects.toThrow('Invalid');
    await expect(client.listServerTypes({ region: 'x.evil.example#' })).rejects.toThrow('Invalid region');
    await expect(client.createServer({ ...input, securityGroupId: 'x' })).rejects.toThrow('Invalid security group');
    expect(calls).toHaveLength(0);
  });
});

describe('AzureClient', () => {
  const credentials = {
    AZURE_PROVISIONING_TENANT_ID: GUID,
    AZURE_PROVISIONING_CLIENT_ID: GUID,
    AZURE_PROVISIONING_CLIENT_SECRET: 'azure-secret-value',
    AZURE_PROVISIONING_SUBSCRIPTION_ID: GUID,
  };
  const client = createCloudProviderClient('azure', credentials, { pollIntervalMs: 1 });
  const sku = (name: string, extra = {}, architecture = 'x64') => ({
    name,
    resourceType: 'virtualMachines',
    capabilities: [
      { name: 'vCPUs', value: '2' },
      { name: 'MemoryGB', value: '4' },
      { name: 'CpuArchitectureType', value: architecture },
      { name: 'HyperVGenerations', value: 'V1,V2' },
    ],
    ...extra,
  });
  const serverId = 'srv-web-0123456789:web';
  const input = {
    name: 'web',
    region: 'westeurope',
    serverType: 'Standard_B2s',
    image: 'ubuntu-24.04',
    userData: '#!/bin/bash',
    sshPublicKey: KEY,
  };

  function fakeAzure(handler: Parameters<typeof fakeHttp>[0]) {
    return fakeHttp((method, url, config) => {
      if (url.startsWith('https://login.microsoftonline.com/'))
        return { data: { access_token: 't', expires_in: 3600 } };

      if (url.endsWith('/skus'))
        return { data: { value: [sku('Standard_B2s'), sku('Standard_B2ps_v2', {}, 'Arm64')] } };

      return handler(method, url, config);
    });
  }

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

  it('prices sizes with disk tier and address, ignoring Windows, spot and future prices', async () => {
    fakeAzure((_method, _url, config) => {
      const filter = String(config.params?.['$filter']);
      const machine = (retailPrice: number, extra = {}) => ({
        armSkuName: 'Standard_B2s',
        skuName: 'B2s',
        meterName: 'B2s',
        productName: 'Virtual Machines BS Series',
        unitOfMeasure: '1 Hour',
        retailPrice,
        effectiveStartDate: '2025-10-01T00:00:00Z',
        ...extra,
      });

      if (filter.includes("'Storage'")) return { data: { Items: [{ meterName: 'E6 LRS Disk', retailPrice: 4 }] } };

      if (filter.includes("'Virtual Network'")) {
        return { data: { Items: [{ meterName: 'Standard IPv4 Static Public IP', retailPrice: 0.004 }] } };
      }

      return {
        data: {
          Items: [
            machine(0.04),
            machine(0.05, { productName: 'Virtual Machines BS Series Windows' }),
            machine(0.01, { skuName: 'B2s Spot' }),
            machine(9, { effectiveStartDate: '2099-01-01T00:00:00Z' }),
          ],
        },
      };
    });

    const types = await client.listServerTypes({ region: 'westeurope', diskSizeGb: 40 });

    // 0.04 x 730 + 4 + 0.004 x 730
    expect(types.find((type) => type.id === 'Standard_B2s')).toMatchObject({ priceMonthly: 36.12, currency: 'EUR' });
    expect(types.find((type) => type.id === 'Standard_B2ps_v2')?.priceMonthly).toBeUndefined();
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

    const other = createCloudProviderClient('azure', credentials);

    fakeHttp(() => ({ status: 401, data: { error: 'invalid_client', error_description: 'azure-secret-value' } }));
    await expect(other.verifyCredentials()).resolves.toBe('rejected');
    await expect(other.getServer(serverId)).rejects.not.toThrow('azure-secret-value');
  });

  it('rejects malformed ids and foreign security groups', async () => {
    const requests = fakeAzure(() => ({}));

    expect(() =>
      createCloudProviderClient('azure', { ...credentials, AZURE_PROVISIONING_TENANT_ID: '../evil' }),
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
});
