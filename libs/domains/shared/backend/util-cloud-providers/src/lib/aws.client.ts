import { CloudWatchClient, GetMetricDataCommand, type MetricDataQuery } from '@aws-sdk/client-cloudwatch';
import {
  AllocateAddressCommand,
  AssociateAddressCommand,
  AuthorizeSecurityGroupIngressCommand,
  CreateNetworkInterfaceCommand,
  CreateSecurityGroupCommand,
  DeleteNetworkInterfaceCommand,
  DeleteSecurityGroupCommand,
  DescribeAddressesCommand,
  DescribeImagesCommand,
  DescribeInstancesCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeInstanceTypesCommand,
  DescribeNetworkInterfacesCommand,
  DescribeRegionsCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcsCommand,
  EC2Client,
  ModifyInstanceAttributeCommand,
  RebootInstancesCommand,
  ReleaseAddressCommand,
  RunInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
  type Filter,
  type Image,
  type Instance,
  type InstanceTypeInfo,
  type ResourceType,
  type Subnet,
  type TagSpecification,
  type _InstanceType,
} from '@aws-sdk/client-ec2';
import { GetProductsCommand, PricingClient } from '@aws-sdk/client-pricing';

import { pollUntil } from './cloud-http';
import {
  HOURS_PER_MONTH,
  encodeUserData,
  normalizeDiskSizeGb,
  randomSuffix,
  requirePattern,
  roundPrice,
  toResourceName,
} from './cloud-input.utils';
import {
  CloudProviderError,
  codeForHttpStatus,
  safeProviderMessage,
  withLeftovers,
  type CloudProviderErrorCode,
} from './cloud-provider.error';
import type {
  CloudArchitecture,
  CloudAvailability,
  CloudClientOptions,
  CloudCredentialCheck,
  CloudLocation,
  CloudMetricChart,
  CloudMetricQuery,
  CloudOsImage,
  CloudProviderClient,
  CloudServer,
  CloudServerStatus,
  CloudServerType,
  CloudServerTypeQuery,
  CreateCloudServerInput,
} from './cloud-provider.types';
import { cachedPublicPrices } from './public-price-cache';

const REGION_ID = /^(?:af|ap|ca|eu|il|me|mx|sa|us)-[a-z]{2,12}-\d$/;
const INSTANCE_TYPE = /^[a-z][a-z0-9-]{0,20}\.[a-z0-9-]{1,20}$/;
const SERVER_ID = /^((?:af|ap|ca|eu|il|me|mx|sa|us)-[a-z]{2,12}-\d):(i-[0-9a-f]{8,17}):([0-9a-f]{10})$/;
const SECURITY_GROUP_ID = /^sg-[0-9a-f]{8,17}$/;
const SUBNET_ID = /^subnet-[0-9a-f]{8,17}$/;
const DEFAULT_REGION = 'eu-central-1';
/** The Price List API only runs in a few regions; prices of every region are available there. */
const PRICING_REGION = 'us-east-1';
const MAX_USER_DATA_BYTES = 16 * 1024;
/** Public IPv4 address, same price in every region. */
const PUBLIC_IPV4_USD_PER_HOUR = 0.005;
const SERVER_TAG = 'cloud-server';
const START_TIMEOUT_MS = 10 * 60_000;
const STOP_TIMEOUT_MS = 10 * 60_000;
const RELEASE_TIMEOUT_MS = 2 * 60_000;
const CANONICAL_OWNER = '099720109477';
const DEBIAN_OWNER = '136693071363';
const IMAGES: ReadonlyArray<{ distribution: string; version: string; label: string; owner: string; name: string }> = [
  { distribution: 'ubuntu', version: '26.04', label: 'Ubuntu 26.04 LTS', ...ubuntu('26.04') },
  { distribution: 'ubuntu', version: '24.04', label: 'Ubuntu 24.04 LTS', ...ubuntu('24.04') },
  { distribution: 'ubuntu', version: '22.04', label: 'Ubuntu 22.04 LTS', ...ubuntu('22.04') },
  { distribution: 'debian', version: '13', label: 'Debian 13', owner: DEBIAN_OWNER, name: 'debian-13-{arch}-*' },
  { distribution: 'debian', version: '12', label: 'Debian 12', owner: DEBIAN_OWNER, name: 'debian-12-{arch}-*' },
];

function ubuntu(version: string): { owner: string; name: string } {
  return { owner: CANONICAL_OWNER, name: `ubuntu/images/hvm-ssd*/ubuntu-*-${version}-{arch}-server-*` };
}

const STATUSES: Readonly<Record<string, CloudServerStatus>> = {
  pending: 'starting',
  running: 'running',
  stopping: 'stopping',
  stopped: 'off',
  'shutting-down': 'deleting',
  terminated: 'deleting',
};
const REJECTED_CREDENTIAL_ERRORS = new Set([
  'AuthFailure',
  'InvalidClientTokenId',
  'SignatureDoesNotMatch',
  'UnrecognizedClientException',
  'IncompleteSignature',
  'InvalidAccessKeyId',
  'MissingAuthenticationToken',
]);
const IN_USE_ERRORS = new Set(['DependencyViolation', 'InvalidNetworkInterface.InUse', 'InvalidIPAddress.InUse']);
const CAPACITY_ERRORS = new Set([
  'InsufficientInstanceCapacity',
  'InsufficientFreeAddressesInSubnet',
  'InsufficientCapacity',
  'Unsupported',
]);
/** Errors with a clearer explanation than AWS gives. */
const EXPLANATIONS: Readonly<Record<string, string>> = {
  AddressLimitExceeded:
    'the account has no Elastic IP address left in this region (raise the EC2-VPC Elastic IPs quota)',
  VcpuLimitExceeded: 'the vCPU quota of the account is used up in this region',
  InstanceLimitExceeded: 'the instance quota of the account is used up in this region',
  OptInRequired: 'the region or image is not enabled in this AWS account',
};
const INSTANCE_PRICE_FILTERS: Readonly<Record<string, string>> = {
  operatingSystem: 'Linux',
  tenancy: 'Shared',
  preInstalledSw: 'NA',
  capacitystatus: 'Used',
  licenseModel: 'No License required',
  marketoption: 'OnDemand',
  productFamily: 'Compute Instance',
};

interface RegionPrices {
  /** USD per hour by instance type. */
  instances: Record<string, number>;
  /** USD per GB and month of gp3 storage. */
  storage: number | null;
}

interface CreatedResources {
  region: string;
  token: string;
  instanceId?: string;
  interfaceIds?: string[];
  allocationId?: string;
  groupId?: string;
}

/**
 * EC2 instances with their own network interface, Elastic IP address and (unless the plan names one) security group.
 * Everything belonging to one server carries the same `cloud-server` tag, which is how it is found for removal.
 */
export class AwsClient implements CloudProviderClient {
  readonly providerId = 'aws' as const;
  private readonly credentials: { accessKeyId: string; secretAccessKey: string };
  private readonly pollIntervalMs: number;
  private readonly ec2Clients = new Map<string, EC2Client>();

  constructor(credentials: { accessKeyId: string; secretAccessKey: string }, options: CloudClientOptions = {}) {
    // Always explicit: the SDK would otherwise look for credentials of the host.
    this.credentials = { accessKeyId: credentials.accessKeyId, secretAccessKey: credentials.secretAccessKey };
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;
  }

  async listLocations(): Promise<CloudLocation[]> {
    const { Regions = [] } = await this.call(() =>
      this.ec2(DEFAULT_REGION).send(
        new DescribeRegionsCommand({
          Filters: [{ Name: 'opt-in-status', Values: ['opt-in-not-required', 'opted-in'] }],
        }),
      ),
    );

    return Regions.map((region) => region.RegionName ?? '')
      .filter((id) => REGION_ID.test(id))
      .map((id) => ({ id, name: id }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const region = requirePattern(query.region ?? DEFAULT_REGION, REGION_ID, 'region');
    const diskSizeGb = normalizeDiskSizeGb(query.diskSizeGb);
    const [types, prices] = await Promise.all([this.describeTypes(region), this.regionPrices(region)]);
    const extrasPerHour =
      prices.storage === null ? null : (prices.storage * diskSizeGb) / HOURS_PER_MONTH + PUBLIC_IPV4_USD_PER_HOUR;

    return types
      .map((type) => {
        const id = String(type.InstanceType);
        const hourly = prices.instances[id];
        // Without the storage price the total would be too low, so the type stays without a price.
        const total = hourly === undefined || extrasPerHour === null ? undefined : hourly + extrasPerHour;

        return {
          id,
          name: id,
          cores: type.VCpuInfo?.DefaultVCpus ?? 0,
          memory: (type.MemoryInfo?.SizeInMiB ?? 0) / 1024,
          disk: diskSizeGb,
          ...(total === undefined
            ? {}
            : { priceMonthly: roundPrice(total * HOURS_PER_MONTH), priceHourly: roundPrice(total, 6) }),
          currency: 'USD',
          architecture: architectureOf(type),
          description: id,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    // Machine images differ per region and change often: the reference is resolved when a server is created.
    return IMAGES.map((image) => ({
      distribution: image.distribution,
      version: image.version,
      ref: `${image.distribution}-${image.version}`,
      label: image.label,
      architectures: ['x86', 'arm'],
    }));
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(region, REGION_ID, 'region');
    requirePattern(serverType, INSTANCE_TYPE, 'server type');

    const { InstanceTypeOfferings = [] } = await this.call(() =>
      this.ec2(region).send(
        new DescribeInstanceTypeOfferingsCommand({
          LocationType: 'region',
          Filters: [{ Name: 'instance-type', Values: [serverType] }],
        }),
      ),
    );

    return InstanceTypeOfferings.length > 0
      ? { isAvailable: true }
      : { isAvailable: false, reason: 'Server type not available in region' };
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    const region = requirePattern(input.region, REGION_ID, 'region');
    const serverType = requirePattern(input.serverType, INSTANCE_TYPE, 'server type');
    const securityGroupId = input.securityGroupId
      ? requirePattern(input.securityGroupId, SECURITY_GROUP_ID, 'security group')
      : undefined;
    const subnetId = input.subnetId ? requirePattern(input.subnetId, SUBNET_ID, 'subnet') : undefined;
    const diskSizeGb = normalizeDiskSizeGb(input.diskSizeGb);
    const userData = encodeUserData(input.userData, input.sshPublicKey, 'AWS', {
      raw: MAX_USER_DATA_BYTES,
      binary: true,
    });
    const name = toResourceName(input.name, 60);
    const token = randomSuffix();
    const created: CreatedResources = { region, token };
    let serverId = '';
    const [typeInfo] = await this.describeTypes(region, [serverType]);

    if (!typeInfo) {
      throw new CloudProviderError('invalid_input', `AWS does not offer ${serverType} in ${region}`);
    }

    const image = await this.findImage(region, input.image, architectureOf(typeInfo) ?? 'x86');
    const subnets = await this.findSubnets(region, serverType, subnetId);

    try {
      const groupId = securityGroupId ?? (await this.createSecurityGroup(created, subnets[0].VpcId ?? '', name));
      const allocationId = await this.allocateAddress(created, name);

      created.instanceId = await this.launch({
        created,
        name,
        serverType,
        image,
        subnets,
        groupId,
        allocationId,
        diskSizeGb,
        userData,
      });
      serverId = `${region}:${created.instanceId}:${token}`;
      await input.onServerId?.(serverId);
      await this.waitForState(region, created.instanceId, 'running', START_TIMEOUT_MS);
    } catch (error) {
      try {
        await this.removeResources(created);
      } catch {
        throw withLeftovers(error, `resources tagged ${SERVER_TAG}=${token} in ${region}`, serverId || undefined);
      }

      throw error;
    }

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    const { region, instanceId, token } = parseServerId(serverId);

    await this.removeResources({ region, instanceId, token });
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const { region, instanceId } = parseServerId(serverId);
    const instance = await this.describeInstance(region, instanceId);
    const state = instance?.State?.Name;

    if (!instance || state === 'terminated') {
      throw new CloudProviderError('not_found', 'The AWS instance does not exist');
    }

    return {
      serverId,
      name: instance.Tags?.find((tag) => tag.Key === 'Name')?.Value ?? instanceId,
      status: STATUSES[state ?? ''] ?? 'unknown',
      providerStatus: state ?? '',
      publicIp: instance.PublicIpAddress ?? '',
      privateIp: instance.PrivateIpAddress,
      region,
      serverType: instance.InstanceType,
      imageRef: instance.Tags?.find((tag) => tag.Key === 'cloud-server-image')?.Value,
    };
  }

  async startServer(serverId: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    await this.call(() => this.ec2(region).send(new StartInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async stopServer(serverId: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    await this.call(() => this.ec2(region).send(new StopInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async restartServer(serverId: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    await this.call(() => this.ec2(region).send(new RebootInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    requirePattern(serverType, INSTANCE_TYPE, 'server type');

    const instance = await this.describeInstance(region, instanceId);
    const [target] = await this.describeTypes(region, [serverType]);

    if (!instance?.InstanceType || !target) {
      throw new CloudProviderError('invalid_input', `AWS cannot change this server to ${serverType}`);
    }

    const [current] = await this.describeTypes(region, [instance.InstanceType]);

    if (current && architectureOf(current) !== architectureOf(target)) {
      throw new CloudProviderError('invalid_input', 'The new server type uses another processor architecture');
    }

    const wasRunning = instance.State?.Name !== 'stopped' && instance.State?.Name !== 'stopping';

    if (instance.State?.Name === 'pending') {
      await this.waitForState(region, instanceId, 'running', START_TIMEOUT_MS);
    }

    if (instance.State?.Name !== 'stopped') {
      await this.stopServer(serverId);
      await this.waitForState(region, instanceId, 'stopped', STOP_TIMEOUT_MS);
    }

    try {
      await this.call(() =>
        this.ec2(region).send(
          new ModifyInstanceAttributeCommand({ InstanceId: instanceId, InstanceType: { Value: serverType } }),
        ),
      );
      await this.startIf(wasRunning, serverId, region, instanceId);
    } catch (error) {
      await this.revertType(region, instanceId, instance.InstanceType);
      await this.startIf(wasRunning, serverId, region, instanceId);

      throw error;
    }
  }

  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const { region, instanceId } = parseServerId(serverId);
    // Basic monitoring stores one value per five minutes.
    const period = Math.max(300, Math.ceil(query.stepSeconds / 300) * 300);
    const metric = (id: string, name: string, stat: string): MetricDataQuery => ({
      Id: id,
      MetricStat: {
        Metric: {
          Namespace: 'AWS/EC2',
          MetricName: name,
          Dimensions: [{ Name: 'InstanceId', Value: instanceId }],
        },
        Period: period,
        Stat: stat,
      },
    });
    const client = new CloudWatchClient(this.clientConfig(region, `https://monitoring.${region}.amazonaws.com`));

    try {
      const { MetricDataResults = [] } = await this.call(() =>
        client.send(
          new GetMetricDataCommand({
            StartTime: query.from,
            EndTime: query.to,
            ScanBy: 'TimestampAscending',
            MetricDataQueries: [
              metric('cpu', 'CPUUtilization', 'Average'),
              metric('netin', 'NetworkIn', 'Sum'),
              metric('netout', 'NetworkOut', 'Sum'),
              metric('diskread', 'EBSReadBytes', 'Sum'),
              metric('diskwrite', 'EBSWriteBytes', 'Sum'),
            ],
          }),
        ),
      );
      const points = (id: string, scale = 1): Array<[number, number]> => {
        const result = MetricDataResults.find((entry) => entry.Id === id);

        return (result?.Timestamps ?? []).map((time, index) => [
          time.getTime(),
          (result?.Values?.[index] ?? 0) * scale,
        ]);
      };
      const charts: CloudMetricChart[] = [
        { key: 'cpu', title: 'CPU', unit: 'percent', series: [{ key: 'cpu', label: 'CPU', points: points('cpu') }] },
        {
          key: 'network-bandwidth',
          title: 'Network traffic (public)',
          unit: 'bytes_per_second',
          series: [
            { key: 'in', label: 'Inbound', points: points('netin', 1 / period) },
            { key: 'out', label: 'Outbound', points: points('netout', 1 / period) },
          ],
        },
        {
          key: 'disk-bandwidth',
          title: 'Disk throughput',
          unit: 'bytes_per_second',
          series: [
            { key: 'read', label: 'Read', points: points('diskread', 1 / period) },
            { key: 'write', label: 'Write', points: points('diskwrite', 1 / period) },
          ],
        },
      ];

      return charts
        .map((chart) => ({ ...chart, series: chart.series.filter((series) => series.points.length > 0) }))
        .filter((chart) => chart.series.length > 0);
    } finally {
      client.destroy();
    }
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      await this.listLocations();
    } catch (error) {
      const { code } = error as CloudProviderError;

      return code === 'credentials' ? 'rejected' : code === 'forbidden' ? 'read_only' : 'unreachable';
    }

    // Dry runs only check the permission and create nothing.
    try {
      await this.ec2(DEFAULT_REGION).send(
        new CreateSecurityGroupCommand({
          GroupName: `permission-check-${randomSuffix()}`,
          Description: 'Permission check',
          DryRun: true,
        }),
      );

      return 'valid';
    } catch (error) {
      const code = (error as { name?: string }).name;

      if (code === 'UnauthorizedOperation') {
        return 'read_only';
      }

      return code === 'DryRunOperation' || code === 'VPCIdNotSpecified' ? 'valid' : 'unreachable';
    }
  }

  /** Lowest-level access for one region; the endpoint is fixed so host-wide endpoint overrides never apply. */
  private ec2(region: string): EC2Client {
    let client = this.ec2Clients.get(region);

    if (!client) {
      client = new EC2Client(this.clientConfig(region, `https://ec2.${region}.amazonaws.com`));
      this.ec2Clients.set(region, client);
    }

    return client;
  }

  private clientConfig(region: string, endpoint: string) {
    return {
      region,
      endpoint,
      credentials: this.credentials,
      maxAttempts: 4,
      requestHandler: { connectionTimeout: 10_000, requestTimeout: 30_000 },
    };
  }

  private async call<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      throw this.toError(error);
    }
  }

  private toError(error: unknown): CloudProviderError {
    if (error instanceof CloudProviderError) {
      return error;
    }

    const { name, message, $metadata } = error as {
      name?: string;
      message?: string;
      $metadata?: { httpStatusCode?: number };
    };
    const providerCode = name ?? 'Error';
    const secrets = [this.credentials.accessKeyId, this.credentials.secretAccessKey];
    const detail = EXPLANATIONS[providerCode] ?? safeProviderMessage(message, secrets);
    let code: CloudProviderErrorCode = codeForHttpStatus($metadata?.httpStatusCode);

    if (REJECTED_CREDENTIAL_ERRORS.has(providerCode)) {
      code = 'credentials';
    } else if (/^(UnauthorizedOperation|AccessDenied)/.test(providerCode)) {
      code = 'forbidden';
    } else if (/NotFound$/.test(providerCode)) {
      code = 'not_found';
    } else if (CAPACITY_ERRORS.has(providerCode)) {
      code = 'capacity';
    }

    // Permission errors carry an encoded blob that helps nobody.
    return code === 'forbidden'
      ? new CloudProviderError(code, 'AWS request failed: the access key lacks a required permission', providerCode)
      : new CloudProviderError(code, `AWS request failed: ${detail || providerCode}`, providerCode);
  }

  private async describeTypes(region: string, only?: string[]): Promise<InstanceTypeInfo[]> {
    const types: InstanceTypeInfo[] = [];
    let nextToken: string | undefined;

    do {
      const page = await this.call(() =>
        this.ec2(region).send(
          new DescribeInstanceTypesCommand(
            only
              ? { Filters: [{ Name: 'instance-type', Values: only }] }
              : {
                  MaxResults: 100,
                  NextToken: nextToken,
                  Filters: [
                    { Name: 'current-generation', Values: ['true'] },
                    { Name: 'bare-metal', Values: ['false'] },
                    { Name: 'supported-usage-class', Values: ['on-demand'] },
                    { Name: 'processor-info.supported-architecture', Values: ['x86_64', 'arm64'] },
                  ],
                },
          ),
        ),
      );

      types.push(...(page.InstanceTypes ?? []));
      nextToken = only ? undefined : page.NextToken;
    } while (nextToken);

    return types;
  }

  /** On-demand Linux prices of a region (public list prices, the same for every account). */
  private async regionPrices(region: string): Promise<RegionPrices> {
    return await cachedPublicPrices(`aws:${region}`, async () => {
      const client = new PricingClient(
        this.clientConfig(PRICING_REGION, `https://api.pricing.${PRICING_REGION}.amazonaws.com`),
      );

      try {
        const instances: Record<string, number> = {};

        for (const product of await this.products(client, { ...INSTANCE_PRICE_FILTERS, regionCode: region })) {
          const type = product.product?.attributes?.['instanceType'];
          const price = onDemandPrice(product, 'Hrs');

          if (type && price !== null && price > 0) {
            instances[type] = price;
          }
        }

        const storage = await this.products(client, {
          productFamily: 'Storage',
          volumeApiName: 'gp3',
          regionCode: region,
        });

        return {
          instances,
          storage: storage.map((item) => onDemandPrice(item, 'GB-Mo')).find((p) => p !== null) ?? null,
        };
      } finally {
        client.destroy();
      }
    });
  }

  private async products(client: PricingClient, filters: Record<string, string>): Promise<PriceListItem[]> {
    const items: PriceListItem[] = [];
    let nextToken: string | undefined;

    do {
      const page = await this.call(() =>
        client.send(
          new GetProductsCommand({
            ServiceCode: 'AmazonEC2',
            FormatVersion: 'aws_v1',
            MaxResults: 100,
            NextToken: nextToken,
            Filters: Object.entries(filters).map(([Field, Value]) => ({ Type: 'TERM_MATCH' as const, Field, Value })),
          }),
        ),
      );

      items.push(...(page.PriceList ?? []).map((entry) => JSON.parse(String(entry)) as PriceListItem));
      nextToken = page.NextToken;
    } while (nextToken);

    return items;
  }

  private async findImage(region: string, imageId: string, architecture: CloudArchitecture): Promise<Image> {
    const known = IMAGES.find((image) => `${image.distribution}-${image.version}` === imageId);

    if (!known) {
      throw new CloudProviderError('invalid_input', 'AWS offers no such image');
    }

    const { Images = [] } = await this.call(() =>
      this.ec2(region).send(
        new DescribeImagesCommand({
          Owners: [known.owner],
          Filters: [
            { Name: 'name', Values: [known.name.replace('{arch}', architecture === 'arm' ? 'arm64' : 'amd64')] },
            { Name: 'architecture', Values: [architecture === 'arm' ? 'arm64' : 'x86_64'] },
            { Name: 'state', Values: ['available'] },
            { Name: 'root-device-type', Values: ['ebs'] },
            { Name: 'virtualization-type', Values: ['hvm'] },
          ],
        }),
      ),
    );
    const [newest] = Images.filter((image) => image.ImageId && image.RootDeviceName).sort((a, b) =>
      (b.CreationDate ?? '').localeCompare(a.CreationDate ?? ''),
    );

    if (!newest) {
      throw new CloudProviderError('invalid_input', `AWS offers no ${known.label} image in ${region}`);
    }

    return newest;
  }

  /** Subnets to try in order: the plan's subnet, or the default subnets of zones that offer the server type. */
  private async findSubnets(region: string, serverType: string, subnetId?: string): Promise<[Subnet, ...Subnet[]]> {
    const client = this.ec2(region);
    let subnets: Subnet[];

    if (subnetId) {
      subnets =
        (await this.call(() => client.send(new DescribeSubnetsCommand({ SubnetIds: [subnetId] })))).Subnets ?? [];
    } else {
      const { Vpcs = [] } = await this.call(() =>
        client.send(new DescribeVpcsCommand({ Filters: [{ Name: 'is-default', Values: ['true'] }] })),
      );
      const vpcId = Vpcs[0]?.VpcId;

      if (!vpcId) {
        throw new CloudProviderError(
          'invalid_input',
          `The AWS account has no default VPC in ${region}; name a subnet in the plan`,
        );
      }

      const [all, offerings] = await Promise.all([
        this.call(() =>
          client.send(
            new DescribeSubnetsCommand({
              Filters: [
                { Name: 'vpc-id', Values: [vpcId] },
                { Name: 'default-for-az', Values: ['true'] },
              ],
            }),
          ),
        ),
        this.call(() =>
          client.send(
            new DescribeInstanceTypeOfferingsCommand({
              LocationType: 'availability-zone',
              Filters: [{ Name: 'instance-type', Values: [serverType] }],
            }),
          ),
        ),
      ]);
      const zones = new Set((offerings.InstanceTypeOfferings ?? []).map((offering) => offering.Location));

      subnets = (all.Subnets ?? []).filter((subnet) => zones.has(subnet.AvailabilityZone));
    }

    const [first, ...rest] = subnets;

    if (!first) {
      throw new CloudProviderError('capacity', `No subnet in ${region} offers ${serverType}`);
    }

    return [first, ...rest];
  }

  private async createSecurityGroup(created: CreatedResources, vpcId: string, name: string): Promise<string> {
    const client = this.ec2(created.region);
    const { GroupId } = await this.call(() =>
      client.send(
        new CreateSecurityGroupCommand({
          GroupName: `${name}-${created.token}`,
          Description: 'All inbound traffic; filtered on the server itself',
          VpcId: vpcId,
          TagSpecifications: tags('security-group', name, created.token),
        }),
      ),
    );

    if (!GroupId) {
      throw new CloudProviderError('failed', 'AWS returned no security group');
    }

    created.groupId = GroupId;

    await this.call(() =>
      client.send(
        new AuthorizeSecurityGroupIngressCommand({
          GroupId,
          IpPermissions: [
            { IpProtocol: '-1', IpRanges: [{ CidrIp: '0.0.0.0/0' }], Ipv6Ranges: [{ CidrIpv6: '::/0' }] },
          ],
        }),
      ),
    );

    return GroupId;
  }

  private async allocateAddress(created: CreatedResources, name: string): Promise<string> {
    const { AllocationId } = await this.call(() =>
      this.ec2(created.region).send(
        new AllocateAddressCommand({ Domain: 'vpc', TagSpecifications: tags('elastic-ip', name, created.token) }),
      ),
    );

    if (!AllocationId) {
      throw new CloudProviderError('failed', 'AWS returned no Elastic IP address');
    }

    created.allocationId = AllocationId;

    return AllocationId;
  }

  /** Starts the instance in the first zone with capacity. The address is attached before boot, so it never changes. */
  private async launch(options: {
    created: CreatedResources;
    name: string;
    serverType: string;
    image: Image;
    subnets: Subnet[];
    groupId: string;
    allocationId: string;
    diskSizeGb: number;
    userData: string;
  }): Promise<string> {
    const { created, name, image } = options;
    const { region, token } = created;
    const client = this.ec2(region);
    const snapshotSize =
      image.BlockDeviceMappings?.find((mapping) => mapping.DeviceName === image.RootDeviceName)?.Ebs?.VolumeSize ?? 0;
    let lastError: unknown;

    for (const [index, subnet] of options.subnets.entries()) {
      const { NetworkInterface } = await this.call(() =>
        client.send(
          new CreateNetworkInterfaceCommand({
            SubnetId: subnet.SubnetId,
            Groups: [options.groupId],
            TagSpecifications: tags('network-interface', name, token),
          }),
        ),
      );
      const interfaceId = NetworkInterface?.NetworkInterfaceId;

      if (!interfaceId) {
        throw new CloudProviderError('failed', 'AWS returned no network interface');
      }

      (created.interfaceIds ??= []).push(interfaceId);

      try {
        await this.call(() =>
          client.send(
            new AssociateAddressCommand({
              AllocationId: options.allocationId,
              NetworkInterfaceId: interfaceId,
              AllowReassociation: true,
            }),
          ),
        );

        const { Instances = [] } = await this.call(() =>
          client.send(
            new RunInstancesCommand({
              ImageId: image.ImageId,
              InstanceType: options.serverType as _InstanceType,
              MinCount: 1,
              MaxCount: 1,
              ClientToken: `${token}-${index}`,
              UserData: options.userData,
              NetworkInterfaces: [{ DeviceIndex: 0, NetworkInterfaceId: interfaceId }],
              MetadataOptions: { HttpTokens: 'required', HttpEndpoint: 'enabled' },
              BlockDeviceMappings: [
                {
                  DeviceName: image.RootDeviceName,
                  Ebs: {
                    VolumeType: 'gp3',
                    VolumeSize: Math.max(options.diskSizeGb, snapshotSize),
                    DeleteOnTermination: true,
                  },
                },
              ],
              TagSpecifications: [
                ...tags('instance', name, token, { 'cloud-server-image': image.Name ?? '' }),
                ...tags('volume', name, token),
              ],
            }),
          ),
        );
        const instanceId = Instances[0]?.InstanceId;

        if (!instanceId) {
          throw new CloudProviderError('failed', 'AWS returned no instance id');
        }

        return instanceId;
      } catch (error) {
        if (!(error instanceof CloudProviderError) || error.code !== 'capacity') {
          throw error;
        }

        lastError = error;
        await this.call(() => client.send(new DeleteNetworkInterfaceCommand({ NetworkInterfaceId: interfaceId })));
      }
    }

    throw lastError;
  }

  /** Uses the known ids as well as the tag: a search right after creation may not find everything yet. */
  private async removeResources(created: CreatedResources): Promise<void> {
    const { region, token, instanceId } = created;
    const client = this.ec2(region);
    const byTag: Filter[] = [{ Name: `tag:${SERVER_TAG}`, Values: [token] }];
    const instanceIds = new Set(instanceId ? [instanceId] : []);
    const { Reservations = [] } = await this.call(() => client.send(new DescribeInstancesCommand({ Filters: byTag })));

    for (const instance of Reservations.flatMap((reservation) => reservation.Instances ?? [])) {
      if (instance.InstanceId) {
        instanceIds.add(instance.InstanceId);
      }
    }

    for (const id of instanceIds) {
      const terminated = await this.ignoreMissing(() =>
        client.send(new TerminateInstancesCommand({ InstanceIds: [id] })),
      );

      if (terminated) {
        await this.waitForState(region, id, 'terminated', STOP_TIMEOUT_MS);
      }
    }

    const { NetworkInterfaces = [] } = await this.call(() =>
      client.send(new DescribeNetworkInterfacesCommand({ Filters: byTag })),
    );

    for (const id of distinct(
      created.interfaceIds,
      NetworkInterfaces.map((entry) => entry.NetworkInterfaceId),
    )) {
      await this.removeWhenUnused(() => client.send(new DeleteNetworkInterfaceCommand({ NetworkInterfaceId: id })));
    }

    const { Addresses = [] } = await this.call(() => client.send(new DescribeAddressesCommand({ Filters: byTag })));

    for (const id of distinct(
      [created.allocationId],
      Addresses.map((entry) => entry.AllocationId),
    )) {
      await this.removeWhenUnused(() => client.send(new ReleaseAddressCommand({ AllocationId: id })));
    }

    const { SecurityGroups = [] } = await this.call(() =>
      client.send(new DescribeSecurityGroupsCommand({ Filters: byTag })),
    );

    for (const id of distinct(
      [created.groupId],
      SecurityGroups.map((entry) => entry.GroupId),
    )) {
      await this.removeWhenUnused(() => client.send(new DeleteSecurityGroupCommand({ GroupId: id })));
    }
  }

  /** AWS needs a moment to notice that a resource is no longer in use. */
  private async removeWhenUnused(action: () => Promise<unknown>): Promise<void> {
    await pollUntil(
      async () => {
        try {
          await this.ignoreMissing(action);

          return true;
        } catch (error) {
          if (IN_USE_ERRORS.has((error as CloudProviderError).providerCode ?? '')) {
            return undefined;
          }

          throw error;
        }
      },
      { intervalMs: this.pollIntervalMs, timeoutMs: RELEASE_TIMEOUT_MS, description: 'AWS resources to be released' },
    );
  }

  private async ignoreMissing(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await this.call(action);

      return true;
    } catch (error) {
      if (error instanceof CloudProviderError && error.code === 'not_found') {
        return false;
      }

      throw error;
    }
  }

  private async describeInstance(region: string, instanceId: string): Promise<Instance | undefined> {
    try {
      const { Reservations = [] } = await this.call(() =>
        this.ec2(region).send(new DescribeInstancesCommand({ InstanceIds: [instanceId] })),
      );

      return Reservations[0]?.Instances?.[0];
    } catch (error) {
      if (error instanceof CloudProviderError && error.code === 'not_found') {
        return undefined;
      }

      throw error;
    }
  }

  private async waitForState(
    region: string,
    instanceId: string,
    target: 'running' | 'stopped' | 'terminated',
    timeoutMs: number,
  ): Promise<void> {
    await pollUntil(
      async () => {
        const instance = await this.describeInstance(region, instanceId);
        const state = instance?.State?.Name;

        if (state === target || (target === 'terminated' && !instance)) {
          return true;
        }

        if (target !== 'terminated' && (state === 'terminated' || state === 'shutting-down')) {
          const reason = safeProviderMessage(instance?.StateReason?.Message, [this.credentials.secretAccessKey]);

          throw new CloudProviderError('failed', `AWS terminated the instance${reason ? `: ${reason}` : ''}`);
        }

        return undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: `the AWS instance to be ${target}` },
    );
  }

  private async startIf(wasRunning: boolean, serverId: string, region: string, instanceId: string): Promise<void> {
    if (wasRunning) {
      await this.startServer(serverId);
      await this.waitForState(region, instanceId, 'running', START_TIMEOUT_MS);
    }
  }

  private async revertType(region: string, instanceId: string, serverType: string): Promise<void> {
    try {
      await this.waitForState(region, instanceId, 'stopped', STOP_TIMEOUT_MS);
      await this.call(() =>
        this.ec2(region).send(
          new ModifyInstanceAttributeCommand({ InstanceId: instanceId, InstanceType: { Value: serverType } }),
        ),
      );
    } catch {
      // The start that follows reports whether the server is usable.
    }
  }
}

interface PriceListItem {
  product?: { attributes?: Record<string, string> };
  terms?: {
    OnDemand?: Record<
      string,
      { priceDimensions?: Record<string, { unit?: string; pricePerUnit?: Record<string, string> }> }
    >;
  };
}

function onDemandPrice(item: PriceListItem, unit: string): number | null {
  for (const term of Object.values(item.terms?.OnDemand ?? {})) {
    for (const dimension of Object.values(term.priceDimensions ?? {})) {
      const price = Number(dimension.pricePerUnit?.['USD']);

      if (dimension.unit === unit && Number.isFinite(price)) {
        return price;
      }
    }
  }

  return null;
}

function architectureOf(type: InstanceTypeInfo): CloudArchitecture | undefined {
  const supported: string[] = type.ProcessorInfo?.SupportedArchitectures ?? [];

  if (supported.includes('x86_64')) {
    return 'x86';
  }

  return supported.includes('arm64') ? 'arm' : undefined;
}

function distinct(...lists: Array<Array<string | undefined> | undefined>): string[] {
  return [...new Set(lists.flatMap((list) => list ?? []).filter((id): id is string => Boolean(id)))];
}

function parseServerId(serverId: string): { region: string; instanceId: string; token: string } {
  const [, region, instanceId, token] = SERVER_ID.exec(serverId) ?? [];

  if (!region || !instanceId || !token) {
    throw new CloudProviderError('invalid_input', 'Invalid server id');
  }

  return { region, instanceId, token };
}

function tags(type: ResourceType, name: string, token: string, extra: Record<string, string> = {}): TagSpecification[] {
  const values: Record<string, string> = { Name: name, [SERVER_TAG]: token, ...extra };

  return [{ ResourceType: type, Tags: Object.entries(values).map(([Key, Value]) => ({ Key, Value })) }];
}
