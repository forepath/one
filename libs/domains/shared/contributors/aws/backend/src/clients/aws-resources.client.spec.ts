import { AWS_TEST_CREDENTIALS, awsError, AwsHandlers, fakeEc2 } from '../testing/aws.testing';
import type { CreatedResources } from '../types/aws.types';

import { AwsApiClient } from './aws-api.client';
import { AwsResourcesClient } from './aws-resources.client';

const fakeAws = fakeEc2<any>;

afterEach(() => jest.restoreAllMocks());

describe('AwsResourcesClient', () => {
  const resources = new AwsResourcesClient(new AwsApiClient(AWS_TEST_CREDENTIALS), 1);
  const region = 'eu-central-1';
  let created: CreatedResources;
  const instance = (state: string, extra = {}) => ({
    Reservations: [{ Instances: [{ InstanceId: 'i-1', State: { Name: state }, ...extra }] }],
  });

  beforeEach(() => {
    created = { region, token: '0123456789' };
  });

  describe('findSubnets', () => {
    const handlers: AwsHandlers<any> = {
      describeVpcs: () => ({ Vpcs: [{ VpcId: 'vpc-1' }] }),
      describeSubnets: () => ({
        Subnets: [
          { SubnetId: 'subnet-a', AvailabilityZone: 'a' },
          { SubnetId: 'subnet-b', AvailabilityZone: 'b' },
        ],
      }),
      describeInstanceTypeOfferings: () => ({ InstanceTypeOfferings: [{ Location: 'b' }] }),
    };

    it('takes the subnet of the plan without looking for others', async () => {
      const calls = fakeAws(handlers);

      await resources.findSubnets(region, 't3.micro', 'subnet-a');
      expect(calls).toEqual([{ name: 'describeSubnets', input: { SubnetIds: ['subnet-a'] } }]);
    });

    it('takes the default subnets of zones that offer the type', async () => {
      fakeAws(handlers);
      await expect(resources.findSubnets(region, 't3.micro')).resolves.toEqual([
        { SubnetId: 'subnet-b', AvailabilityZone: 'b' },
      ]);
    });

    it('explains a missing default network and missing capacity', async () => {
      fakeAws({});
      await expect(resources.findSubnets(region, 't3.micro')).rejects.toThrow('no default VPC in eu-central-1');
      fakeAws({ ...handlers, describeInstanceTypeOfferings: () => ({}) });
      await expect(resources.findSubnets(region, 't3.micro')).rejects.toMatchObject({ code: 'capacity' });
    });
  });

  describe('createSecurityGroup', () => {
    it('opens a tagged group for all inbound traffic', async () => {
      const calls = fakeAws({ createSecurityGroup: () => ({ GroupId: 'sg-1' }) });

      await expect(resources.createSecurityGroup(created, 'vpc-1', 'web')).resolves.toBe('sg-1');
      expect(calls[0].input).toMatchObject({ GroupName: 'web-0123456789', VpcId: 'vpc-1' });
      expect(calls[0].input.TagSpecifications[0].Tags).toContainEqual({ Key: 'cloud-server', Value: '0123456789' });
      expect(calls[1]).toMatchObject({ name: 'authorizeSecurityGroupIngress', input: { GroupId: 'sg-1' } });
    });

    it('remembers the group even when it cannot be opened, so it is removed later', async () => {
      fakeAws({
        createSecurityGroup: () => ({ GroupId: 'sg-1' }),
        authorizeSecurityGroupIngress: () => Promise.reject(awsError('InvalidPermission')),
      });
      await expect(resources.createSecurityGroup(created, 'vpc-1', 'web')).rejects.toThrow('InvalidPermission');
      expect(created.groupId).toBe('sg-1');
    });

    it('fails without an id', async () => {
      fakeAws({});
      await expect(resources.createSecurityGroup(created, 'vpc-1', 'web')).rejects.toThrow('no security group');
    });
  });

  it('allocates a tagged address and remembers it', async () => {
    const calls = fakeAws({ allocateAddress: () => ({ AllocationId: 'eipalloc-1' }) });

    await expect(resources.allocateAddress(created, 'web')).resolves.toBe('eipalloc-1');
    expect(created.allocationId).toBe('eipalloc-1');
    expect(calls[0].input).toMatchObject({ Domain: 'vpc', TagSpecifications: [{ ResourceType: 'elastic-ip' }] });
    fakeAws({});
    await expect(resources.allocateAddress(created, 'web')).rejects.toThrow('no Elastic IP address');
  });

  describe('launch', () => {
    const options = () => ({
      created,
      name: 'web',
      serverType: 't3.micro',
      image: { ImageId: 'ami-1', RootDeviceName: '/dev/sda1' },
      subnets: [{ SubnetId: 'subnet-a' }, { SubnetId: 'subnet-b' }],
      groupId: 'sg-1',
      allocationId: 'eipalloc-1',
      diskSizeGb: 40,
      userData: 'dXNlcg==',
    });
    let interfaces = 0;
    const createNetworkInterface = () => ({ NetworkInterface: { NetworkInterfaceId: `eni-${++interfaces}` } });

    beforeEach(() => {
      interfaces = 0;
    });

    it('uses another client token per zone', async () => {
      const calls = fakeAws({
        createNetworkInterface,
        runInstances: ({ ClientToken: token }) => {
          if (token.endsWith('-0')) throw awsError('InsufficientInstanceCapacity', 500);

          return { Instances: [{ InstanceId: 'i-1' }] };
        },
      });

      await expect(resources.launch(options())).resolves.toBe('i-1');
      expect(created.interfaceIds).toEqual(['eni-1', 'eni-2']);

      const runs = calls.filter(({ name }) => name === 'runInstances').map(({ input }) => input);

      expect(runs.map((input) => input.ClientToken)).toEqual(['0123456789-0', '0123456789-1']);
      expect(runs[1].BlockDeviceMappings[0].Ebs).toMatchObject({ VolumeSize: 40, DeleteOnTermination: true });
    });

    it('reports missing capacity when no zone is left', async () => {
      const calls = fakeAws({
        createNetworkInterface,
        runInstances: () => Promise.reject(awsError('InsufficientInstanceCapacity', 500)),
      });

      await expect(resources.launch(options())).rejects.toMatchObject({ code: 'capacity' });
      expect(calls.filter(({ name }) => name === 'deleteNetworkInterface')).toHaveLength(2);
    });

    it('does not try other zones after any other error', async () => {
      const calls = fakeAws({
        createNetworkInterface,
        runInstances: () => Promise.reject(awsError('InvalidParameterValue')),
      });

      await expect(resources.launch(options())).rejects.toMatchObject({ code: 'invalid_input' });
      expect(calls.filter(({ name }) => name === 'runInstances')).toHaveLength(1);
    });
  });

  describe('removeResources', () => {
    it('removes known and tagged resources once each, the instance first', async () => {
      const calls = fakeAws({
        describeInstances: ({ InstanceIds: ids }) => (ids ? instance('terminated') : instance('running')),
        describeNetworkInterfaces: () => ({
          NetworkInterfaces: [{ NetworkInterfaceId: 'eni-1' }, { NetworkInterfaceId: 'eni-2' }],
        }),
        describeAddresses: () => ({ Addresses: [{ AllocationId: 'eipalloc-1' }] }),
        describeSecurityGroups: () => ({ SecurityGroups: [{ GroupId: 'sg-2' }] }),
      });

      await resources.removeResources({
        ...created,
        instanceId: 'i-1',
        interfaceIds: ['eni-1'],
        allocationId: 'eipalloc-1',
        groupId: 'sg-1',
      });
      expect(calls.filter(({ name }) => !name.startsWith('describe')).map(({ input }) => input)).toEqual([
        { InstanceIds: ['i-1'] },
        { NetworkInterfaceId: 'eni-1' },
        { NetworkInterfaceId: 'eni-2' },
        { AllocationId: 'eipalloc-1' },
        { GroupId: 'sg-1' },
        { GroupId: 'sg-2' },
      ]);
    });

    it('stops at errors that waiting does not solve', async () => {
      fakeAws({ releaseAddress: () => Promise.reject(awsError('UnauthorizedOperation', 403)) });
      await expect(resources.removeResources({ ...created, allocationId: 'eipalloc-1' })).rejects.toMatchObject({
        code: 'forbidden',
      });
    });
  });

  it('knows no instance that is missing, but reports other errors', async () => {
    fakeAws({ describeInstances: () => Promise.reject(awsError('InvalidInstanceID.NotFound')) });
    await expect(resources.describeInstance(region, 'i-1')).resolves.toBeUndefined();
    fakeAws({ describeInstances: () => Promise.reject(awsError('InternalError', 500)) });
    await expect(resources.describeInstance(region, 'i-1')).rejects.toMatchObject({ code: 'unavailable' });
  });

  describe('waitForState', () => {
    it('asks until the state is reached', async () => {
      const states = ['pending', 'pending', 'running'];
      const calls = fakeAws({ describeInstances: () => instance(states.shift() ?? 'unexpected') });

      await resources.waitForState(region, 'i-1', 'running', 1000);
      expect(calls).toHaveLength(3);
    });

    it('counts a missing instance as terminated', async () => {
      fakeAws({});
      await expect(resources.waitForState(region, 'i-1', 'terminated', 1000)).resolves.toBeUndefined();
    });

    it('explains why an instance was terminated instead of started', async () => {
      fakeAws({
        describeInstances: () => instance('terminated', { StateReason: { Message: 'Volume limit of AKIAEXAMPLE' } }),
      });
      await expect(resources.waitForState(region, 'i-1', 'running', 1000)).rejects.toThrow(
        'AWS terminated the instance: Volume limit of ***',
      );
    });

    it('gives up after the time limit', async () => {
      fakeAws({ describeInstances: () => instance('pending') });
      await expect(resources.waitForState(region, 'i-1', 'running', 5)).rejects.toMatchObject({ code: 'timeout' });
    });
  });
});
