import {
  type _InstanceType,
  AllocateAddressCommand,
  AssociateAddressCommand,
  AuthorizeSecurityGroupIngressCommand,
  CreateNetworkInterfaceCommand,
  CreateSecurityGroupCommand,
  DeleteNetworkInterfaceCommand,
  DeleteSecurityGroupCommand,
  DescribeAddressesCommand,
  DescribeInstancesCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeNetworkInterfacesCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcsCommand,
  type Filter,
  type Image,
  type Instance,
  ReleaseAddressCommand,
  RunInstancesCommand,
  type Subnet,
  TerminateInstancesCommand,
} from '@aws-sdk/client-ec2';
import { CloudProviderError, pollUntil } from '@forepath/shared/backend/util-cloud-providers';

import { SERVER_TAG, STOP_TIMEOUT_MS } from '../constants/aws.constants';
import { type CreatedResources } from '../types/aws.types';
import { distinct, tags } from '../utils/aws.utils';

import { AwsApiClient } from './aws-api.client';

const RELEASE_TIMEOUT_MS = 2 * 60_000;
const IN_USE_ERRORS = new Set(['DependencyViolation', 'InvalidNetworkInterface.InUse', 'InvalidIPAddress.InUse']);

/**
 * Servers with everything that belongs to them. All parts of one server carry the same `cloud-server` tag, which is how
 * they are found for removal.
 */
export class AwsResourcesClient {
  constructor(
    private readonly api: AwsApiClient,
    private readonly pollIntervalMs: number,
  ) {}

  /** Subnets to try in order: the plan's subnet, or the default subnets of zones that offer the server type. */
  async findSubnets(region: string, serverType: string, subnetId?: string): Promise<[Subnet, ...Subnet[]]> {
    const client = this.api.ec2(region);
    let subnets: Subnet[];

    if (subnetId) {
      subnets =
        (await this.api.call(() => client.send(new DescribeSubnetsCommand({ SubnetIds: [subnetId] })))).Subnets ?? [];
    } else {
      const { Vpcs = [] } = await this.api.call(() =>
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
        this.api.call(() =>
          client.send(
            new DescribeSubnetsCommand({
              Filters: [
                { Name: 'vpc-id', Values: [vpcId] },
                { Name: 'default-for-az', Values: ['true'] },
              ],
            }),
          ),
        ),
        this.api.call(() =>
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

  async createSecurityGroup(created: CreatedResources, vpcId: string, name: string): Promise<string> {
    const client = this.api.ec2(created.region);
    const { GroupId } = await this.api.call(() =>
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

    await this.api.call(() =>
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

  async allocateAddress(created: CreatedResources, name: string): Promise<string> {
    const { AllocationId } = await this.api.call(() =>
      this.api
        .ec2(created.region)
        .send(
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
  async launch(options: {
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
    const client = this.api.ec2(region);
    const snapshotSize =
      image.BlockDeviceMappings?.find((mapping) => mapping.DeviceName === image.RootDeviceName)?.Ebs?.VolumeSize ?? 0;
    let lastError: unknown;

    for (const [index, subnet] of options.subnets.entries()) {
      const { NetworkInterface } = await this.api.call(() =>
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
        await this.api.call(() =>
          client.send(
            new AssociateAddressCommand({
              AllocationId: options.allocationId,
              NetworkInterfaceId: interfaceId,
              AllowReassociation: true,
            }),
          ),
        );

        const { Instances = [] } = await this.api.call(() =>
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
        await this.api.call(() => client.send(new DeleteNetworkInterfaceCommand({ NetworkInterfaceId: interfaceId })));
      }
    }

    throw lastError;
  }

  /** Uses the known ids as well as the tag: a search right after creation may not find everything yet. */
  async removeResources(created: CreatedResources): Promise<void> {
    const { region, token, instanceId } = created;
    const client = this.api.ec2(region);
    const byTag: Filter[] = [{ Name: `tag:${SERVER_TAG}`, Values: [token] }];
    const instanceIds = new Set(instanceId ? [instanceId] : []);
    const { Reservations = [] } = await this.api.call(() =>
      client.send(new DescribeInstancesCommand({ Filters: byTag })),
    );

    for (const instance of Reservations.flatMap((reservation) => reservation.Instances ?? [])) {
      if (instance.InstanceId) {
        instanceIds.add(instance.InstanceId);
      }
    }

    for (const id of instanceIds) {
      const terminated = await this.api.ignoreMissing(() =>
        client.send(new TerminateInstancesCommand({ InstanceIds: [id] })),
      );

      if (terminated) {
        await this.waitForState(region, id, 'terminated', STOP_TIMEOUT_MS);
      }
    }

    const { NetworkInterfaces = [] } = await this.api.call(() =>
      client.send(new DescribeNetworkInterfacesCommand({ Filters: byTag })),
    );

    for (const id of distinct(
      created.interfaceIds,
      NetworkInterfaces.map((entry) => entry.NetworkInterfaceId),
    )) {
      await this.removeWhenUnused(() => client.send(new DeleteNetworkInterfaceCommand({ NetworkInterfaceId: id })));
    }

    const { Addresses = [] } = await this.api.call(() => client.send(new DescribeAddressesCommand({ Filters: byTag })));

    for (const id of distinct(
      [created.allocationId],
      Addresses.map((entry) => entry.AllocationId),
    )) {
      await this.removeWhenUnused(() => client.send(new ReleaseAddressCommand({ AllocationId: id })));
    }

    const { SecurityGroups = [] } = await this.api.call(() =>
      client.send(new DescribeSecurityGroupsCommand({ Filters: byTag })),
    );

    for (const id of distinct(
      [created.groupId],
      SecurityGroups.map((entry) => entry.GroupId),
    )) {
      await this.removeWhenUnused(() => client.send(new DeleteSecurityGroupCommand({ GroupId: id })));
    }
  }

  async describeInstance(region: string, instanceId: string): Promise<Instance | undefined> {
    try {
      const { Reservations = [] } = await this.api.call(() =>
        this.api.ec2(region).send(new DescribeInstancesCommand({ InstanceIds: [instanceId] })),
      );

      return Reservations[0]?.Instances?.[0];
    } catch (error) {
      if (error instanceof CloudProviderError && error.code === 'not_found') {
        return undefined;
      }

      throw error;
    }
  }

  async waitForState(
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
          const reason = this.api.safeMessage(instance?.StateReason?.Message);

          throw new CloudProviderError('failed', `AWS terminated the instance${reason ? `: ${reason}` : ''}`);
        }

        return undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: `the AWS instance to be ${target}` },
    );
  }

  /** AWS needs a moment to notice that a resource is no longer in use. */
  private async removeWhenUnused(action: () => Promise<unknown>): Promise<void> {
    await pollUntil(
      async () => {
        try {
          await this.api.ignoreMissing(action);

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
}
