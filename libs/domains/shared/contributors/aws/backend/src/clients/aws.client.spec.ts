import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import { CloudWatchClient } from '@aws-sdk/client-cloudwatch';
import {
  compactUserData,
  createCloudProviderClient,
  encodeUserData,
} from '@forepath/shared/backend/util-cloud-providers';

import { AWS_PROVIDER } from '../contributions/aws.provider';
import { awsError, AwsHandlers, fakeEc2 } from '../testing/aws.testing';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const fakeAws = fakeEc2<any>;
const namesOf = (calls: Array<{ name: string }>) => calls.map(({ name }) => name);

afterEach(() => jest.restoreAllMocks());

describe('AwsClient', () => {
  const client = createCloudProviderClient(
    AWS_PROVIDER,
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
  const world = (overrides: AwsHandlers<any> = {}) => ({
    describeInstanceTypes: () => ({ InstanceTypes: [typeInfo('t3.micro')] }),
    describeImages: () => ({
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
    describeVpcs: () => ({ Vpcs: [{ VpcId: 'vpc-1' }] }),
    describeSubnets: () => ({
      Subnets: [
        { SubnetId: 'subnet-a', VpcId: 'vpc-1', AvailabilityZone: 'a' },
        { SubnetId: 'subnet-b', VpcId: 'vpc-1', AvailabilityZone: 'b' },
      ],
    }),
    describeInstanceTypeOfferings: () => ({ InstanceTypeOfferings: [{ Location: 'a' }, { Location: 'b' }] }),
    createSecurityGroup: () => ({ GroupId: 'sg-1' }),
    allocateAddress: () => ({ AllocationId: 'eipalloc-1' }),
    createNetworkInterface: () => ({ NetworkInterface: { NetworkInterfaceId: 'eni-1' } }),
    runInstances: () => ({ Instances: [{ InstanceId: 'i-0123456789abcdef0' }] }),
    describeInstances: () => ({
      Reservations: [
        { Instances: [{ InstanceId: 'i-0123456789abcdef0', InstanceType: 't3.micro', State: { Name: state } }] },
      ],
    }),
    terminateInstances: () => {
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
        runInstances: (value) => {
          run = value;

          return { Instances: [{ InstanceId: 'i-0123456789abcdef0' }] };
        },
      }),
    );
    const { serverId } = await client.createServer(input);

    expect(serverId).toMatch(/^eu-central-1:i-0123456789abcdef0:[0-9a-f]{10}$/);
    expect(namesOf(calls).indexOf('associateAddress')).toBeLessThan(namesOf(calls).indexOf('runInstances'));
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
        runInstances: () => {
          if (++attempts === 1) throw awsError('InsufficientInstanceCapacity', 500);

          return { Instances: [{ InstanceId: 'i-0123456789abcdef0' }] };
        },
      }),
    );

    await client.createServer(input);
    expect(namesOf(calls).filter((name) => name === 'createNetworkInterface')).toHaveLength(2);
    expect(namesOf(calls).filter((name) => name === 'deleteNetworkInterface')).toHaveLength(1);
  });

  it('removes everything it created when the launch fails', async () => {
    const calls = fakeAws(
      world({
        runInstances: () => {
          throw awsError('VcpuLimitExceeded');
        },
        describeInstances: () => ({}),
      }),
    );

    await expect(client.createServer(input)).rejects.toThrow('vCPU quota');
    expect(namesOf(calls)).toEqual(
      expect.arrayContaining(['deleteNetworkInterface', 'releaseAddress', 'deleteSecurityGroup']),
    );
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
        describeSecurityGroups: () => ({ SecurityGroups: [{ GroupId: 'sg-1' }] }),
        deleteSecurityGroup: () => {
          if (++releases < 3) throw awsError('DependencyViolation');

          throw awsError('InvalidGroup.NotFound');
        },
        describeAddresses: () => ({ Addresses: [{ AllocationId: 'eipalloc-1' }] }),
      }),
    );

    await client.deleteServer('eu-central-1:i-0123456789abcdef0:0123456789');
    expect(releases).toBe(3);
    expect(namesOf(calls)).toEqual(expect.arrayContaining(['terminateInstances', 'releaseAddress']));
  });

  it('goes back to the old type when the new one cannot start', async () => {
    const types: string[] = [];
    let starts = 0;

    state = 'running';
    fakeAws(
      world({
        describeInstanceTypes: (value) => ({ InstanceTypes: [typeInfo(value.Filters[0].Values[0])] }),
        stopInstances: () => ((state = 'stopped'), {}),
        modifyInstanceAttribute: (value) => (types.push(value.InstanceType.Value), {}),
        startInstances: () => {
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

  it('verifies permissions with a dry run and hides credentials', async () => {
    const check = async (name: string) => {
      fakeAws({
        createSecurityGroup: (value) => {
          expect(value.DryRun).toBe(true);
          throw awsError(name);
        },
      });

      return await client.verifyCredentials();
    };

    await expect(check('DryRunOperation')).resolves.toBe('valid');
    await expect(check('UnauthorizedOperation')).resolves.toBe('read_only');
    fakeAws({
      describeRegions: () => {
        throw awsError('AuthFailure', 401);
      },
    });
    await expect(client.verifyCredentials()).resolves.toBe('rejected');

    fakeAws({
      startInstances: () => {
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

  describe('getServer', () => {
    const serverId = 'eu-central-1:i-0123456789abcdef0:0123456789';

    it.each([
      ['pending', 'starting'],
      ['running', 'running'],
      ['stopping', 'stopping'],
      ['stopped', 'off'],
      ['shutting-down', 'deleting'],
      ['other', 'unknown'],
    ])('maps the state %s to %s', async (name, status) => {
      fakeAws({
        describeInstances: () => ({
          Reservations: [
            {
              Instances: [
                {
                  InstanceType: 't3.micro',
                  PublicIpAddress: '203.0.113.5',
                  PrivateIpAddress: '10.0.0.5',
                  State: { Name: name },
                  Tags: [
                    { Key: 'Name', Value: 'web' },
                    { Key: 'cloud-server-image', Value: 'ubuntu-noble' },
                  ],
                },
              ],
            },
          ],
        }),
      });

      await expect(client.getServer(serverId)).resolves.toEqual({
        serverId,
        name: 'web',
        status,
        providerStatus: name,
        publicIp: '203.0.113.5',
        privateIp: '10.0.0.5',
        region: 'eu-central-1',
        serverType: 't3.micro',
        imageRef: 'ubuntu-noble',
      });
    });

    it('treats terminated and unknown instances as missing', async () => {
      state = 'terminated';
      fakeAws(world());
      await expect(client.getServer(serverId)).rejects.toMatchObject({ code: 'not_found' });
      fakeAws({});
      await expect(client.getServer(serverId)).rejects.toMatchObject({ code: 'not_found' });
    });
  });

  it('asks for metrics in steps of five minutes and returns rates per second', async () => {
    const time = new Date('2026-12-20T10:00:00Z');
    const send = jest.spyOn(CloudWatchClient.prototype, 'send').mockImplementation((async () => ({
      MetricDataResults: [
        { Id: 'cpu', Timestamps: [time], Values: [12] },
        { Id: 'netin', Timestamps: [time], Values: [1200] },
      ],
    })) as never);
    const destroy = jest.spyOn(CloudWatchClient.prototype, 'destroy');
    const charts = await client.getMetrics('eu-central-1:i-0123456789abcdef0:0123456789', {
      from: new Date('2026-12-20T00:00:00Z'),
      to: new Date('2026-12-21T00:00:00Z'),
      stepSeconds: 400,
    });
    const { MetricDataQueries: queries } = (send.mock.calls[0][0] as unknown as { input: any }).input;

    expect(queries[0].MetricStat).toMatchObject({
      Metric: { Dimensions: [{ Name: 'InstanceId', Value: 'i-0123456789abcdef0' }] },
      Period: 600,
    });
    expect(charts.map(({ key, series }) => [key, series.map(({ points }) => points)])).toEqual([
      ['cpu', [[[time.getTime(), 12]]]],
      ['network-bandwidth', [[[time.getTime(), 2]]]],
    ]);
    expect(destroy).toHaveBeenCalled();
  });
});
