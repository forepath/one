import { CloudWatchClient, GetMetricDataCommand, type MetricDataQuery } from '@aws-sdk/client-cloudwatch';
import {
  CreateSecurityGroupCommand,
  ModifyInstanceAttributeCommand,
  RebootInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
} from '@aws-sdk/client-ec2';
import {
  chartsWithSamples,
  type CloudAvailability,
  type CloudClientOptions,
  type CloudCredentialCheck,
  type CloudLocation,
  type CloudMetricChart,
  type CloudMetricQuery,
  type CloudOsImage,
  type CloudProviderClient,
  CloudProviderError,
  type CloudServer,
  type CloudServerStatus,
  type CloudServerType,
  type CloudServerTypeQuery,
  type CreateCloudServerInput,
  encodeUserData,
  normalizeDiskSizeGb,
  randomSuffix,
  requirePattern,
  toResourceName,
  withLeftovers,
} from '@forepath/shared/backend/util-cloud-providers';

import { DEFAULT_REGION, INSTANCE_TYPE, REGION_ID, SERVER_TAG, STOP_TIMEOUT_MS } from '../constants/aws.constants';
import { type CreatedResources } from '../types/aws.types';
import { architectureOf, parseServerId } from '../utils/aws.utils';

import { AwsApiClient } from './aws-api.client';
import { AwsCatalogClient } from './aws-catalog.client';
import { AwsResourcesClient } from './aws-resources.client';

const SECURITY_GROUP_ID = /^sg-[0-9a-f]{8,17}$/;
const SUBNET_ID = /^subnet-[0-9a-f]{8,17}$/;
const MAX_USER_DATA_BYTES = 16 * 1024;
const START_TIMEOUT_MS = 10 * 60_000;
const STATUSES: Readonly<Record<string, CloudServerStatus>> = {
  pending: 'starting',
  running: 'running',
  stopping: 'stopping',
  stopped: 'off',
  'shutting-down': 'deleting',
  terminated: 'deleting',
};

/**
 * EC2 instances with their own network interface, Elastic IP address and (unless the plan names one) security group.
 */
export class AwsClient implements CloudProviderClient {
  private readonly api: AwsApiClient;
  private readonly catalog: AwsCatalogClient;
  private readonly resources: AwsResourcesClient;

  constructor(credentials: { accessKeyId: string; secretAccessKey: string }, options: CloudClientOptions = {}) {
    this.api = new AwsApiClient(credentials);
    this.catalog = new AwsCatalogClient(this.api);
    this.resources = new AwsResourcesClient(this.api, options.pollIntervalMs ?? 5000);
  }

  listLocations(): Promise<CloudLocation[]> {
    return this.catalog.listLocations();
  }

  listServerTypes(query?: CloudServerTypeQuery): Promise<CloudServerType[]> {
    return this.catalog.listServerTypes(query);
  }

  listOsImages(): Promise<CloudOsImage[]> {
    return this.catalog.listOsImages();
  }

  checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    return this.catalog.checkAvailability(region, serverType);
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
    const [typeInfo] = await this.catalog.describeTypes(region, [serverType]);

    if (!typeInfo) {
      throw new CloudProviderError('invalid_input', `AWS does not offer ${serverType} in ${region}`);
    }

    const image = await this.catalog.findImage(region, input.image, architectureOf(typeInfo) ?? 'x86');
    const subnets = await this.resources.findSubnets(region, serverType, subnetId);

    try {
      const groupId =
        securityGroupId ?? (await this.resources.createSecurityGroup(created, subnets[0].VpcId ?? '', name));
      const allocationId = await this.resources.allocateAddress(created, name);

      created.instanceId = await this.resources.launch({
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
      await this.resources.waitForState(region, created.instanceId, 'running', START_TIMEOUT_MS);
    } catch (error) {
      try {
        await this.resources.removeResources(created);
      } catch {
        throw withLeftovers(error, `resources tagged ${SERVER_TAG}=${token} in ${region}`, serverId || undefined);
      }

      throw error;
    }

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    const { region, instanceId, token } = parseServerId(serverId);

    await this.resources.removeResources({ region, instanceId, token });
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const { region, instanceId } = parseServerId(serverId);
    const instance = await this.resources.describeInstance(region, instanceId);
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

    await this.api.call(() => this.api.ec2(region).send(new StartInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async stopServer(serverId: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    await this.api.call(() => this.api.ec2(region).send(new StopInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async restartServer(serverId: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    await this.api.call(() => this.api.ec2(region).send(new RebootInstancesCommand({ InstanceIds: [instanceId] })));
  }

  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const { region, instanceId } = parseServerId(serverId);

    requirePattern(serverType, INSTANCE_TYPE, 'server type');

    const instance = await this.resources.describeInstance(region, instanceId);
    const [target] = await this.catalog.describeTypes(region, [serverType]);

    if (!instance?.InstanceType || !target) {
      throw new CloudProviderError('invalid_input', `AWS cannot change this server to ${serverType}`);
    }

    const [current] = await this.catalog.describeTypes(region, [instance.InstanceType]);

    if (current && architectureOf(current) !== architectureOf(target)) {
      throw new CloudProviderError('invalid_input', 'The new server type uses another processor architecture');
    }

    const wasRunning = instance.State?.Name !== 'stopped' && instance.State?.Name !== 'stopping';

    if (instance.State?.Name === 'pending') {
      await this.resources.waitForState(region, instanceId, 'running', START_TIMEOUT_MS);
    }

    if (instance.State?.Name !== 'stopped') {
      await this.stopServer(serverId);
      await this.resources.waitForState(region, instanceId, 'stopped', STOP_TIMEOUT_MS);
    }

    try {
      await this.api.call(() =>
        this.api
          .ec2(region)
          .send(new ModifyInstanceAttributeCommand({ InstanceId: instanceId, InstanceType: { Value: serverType } })),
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
    const client = new CloudWatchClient(this.api.clientConfig(region, `https://monitoring.${region}.amazonaws.com`));

    try {
      const { MetricDataResults = [] } = await this.api.call(() =>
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

      return chartsWithSamples(charts);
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
      await this.api.ec2(DEFAULT_REGION).send(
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

  private async startIf(wasRunning: boolean, serverId: string, region: string, instanceId: string): Promise<void> {
    if (wasRunning) {
      await this.startServer(serverId);
      await this.resources.waitForState(region, instanceId, 'running', START_TIMEOUT_MS);
    }
  }

  private async revertType(region: string, instanceId: string, serverType: string): Promise<void> {
    try {
      await this.resources.waitForState(region, instanceId, 'stopped', STOP_TIMEOUT_MS);
      await this.api.call(() =>
        this.api
          .ec2(region)
          .send(new ModifyInstanceAttributeCommand({ InstanceId: instanceId, InstanceType: { Value: serverType } })),
      );
    } catch {
      // The start that follows reports whether the server is usable.
    }
  }
}
