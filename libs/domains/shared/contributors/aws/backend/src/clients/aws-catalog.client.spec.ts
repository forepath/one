import { PricingClient } from '@aws-sdk/client-pricing';
import { clearPublicPriceCache } from '@forepath/shared/backend/util-cloud-providers';

import { AWS_TEST_CREDENTIALS, AwsCommand, awsPriceItem, fakeEc2 } from '../testing/aws.testing';

import { AwsApiClient } from './aws-api.client';
import { AwsCatalogClient } from './aws-catalog.client';

const fakeAws = fakeEc2<any>;

beforeEach(() => clearPublicPriceCache());
afterEach(() => jest.restoreAllMocks());

describe('AwsCatalogClient', () => {
  const catalog = new AwsCatalogClient(new AwsApiClient(AWS_TEST_CREDENTIALS));
  const typeInfo = (id: string, architecture = 'x86_64') => ({
    InstanceType: id,
    VCpuInfo: { DefaultVCpus: 2 },
    MemoryInfo: { SizeInMiB: 1024 },
    ProcessorInfo: { SupportedArchitectures: [architecture] },
  });
  const fakePrices = (answer: (isStorage: boolean, input: any) => object) =>
    jest.spyOn(PricingClient.prototype, 'send').mockImplementation((async ({ input }: AwsCommand<any>) =>
      answer(
        input.Filters.some((filter: { Value: string }) => filter.Value === 'Storage'),
        input,
      )) as never);

  it('lists the regions that are enabled in the account', async () => {
    const calls = fakeAws({
      describeRegions: () => ({ Regions: [{ RegionName: 'eu-west-1' }, { RegionName: 'x.evil.example' }, {}] }),
    });

    await expect(catalog.listLocations()).resolves.toEqual([{ id: 'eu-west-1', name: 'eu-west-1' }]);
    expect(calls[0].input.Filters).toEqual([{ Name: 'opt-in-status', Values: ['opt-in-not-required', 'opted-in'] }]);
  });

  it('adds disk and address to the hourly price and leaves incomplete prices out', async () => {
    fakeAws({
      describeInstanceTypes: () => ({ InstanceTypes: [typeInfo('t4g.nano', 'arm64'), typeInfo('t3.micro')] }),
    });
    fakePrices((isStorage) => ({
      PriceList: [
        isStorage ? awsPriceItem({}, 'GB-Mo', '0.10') : awsPriceItem({ instanceType: 't3.micro' }, 'Hrs', '0.012'),
      ],
    }));

    const types = await catalog.listServerTypes({ region: 'eu-central-1', diskSizeGb: 73 });

    expect(types.map(({ id }) => id)).toEqual(['t3.micro', 't4g.nano']);
    // (0.012 + 0.005) x 730 + 73 x 0.10
    expect(types[0]).toMatchObject({ priceMonthly: 19.71, disk: 73, cores: 2, memory: 1 });
    expect(types[1]).toMatchObject({ architecture: 'arm' });
    expect(types[1].priceMonthly).toBeUndefined();
  });

  it('names no price when the price of the disk is missing', async () => {
    fakeAws({ describeInstanceTypes: () => ({ InstanceTypes: [typeInfo('t3.micro')] }) });
    fakePrices((isStorage) =>
      isStorage ? {} : { PriceList: [awsPriceItem({ instanceType: 't3.micro' }, 'Hrs', '0.012')] },
    );

    const [type] = await catalog.listServerTypes();

    expect(type).toMatchObject({ id: 't3.micro', disk: 32 });
    expect(type).not.toHaveProperty('priceMonthly');
  });

  it('reads all pages of types and prices, and the prices only once', async () => {
    fakeAws({
      describeInstanceTypes: ({ NextToken: token }) =>
        token ? { InstanceTypes: [typeInfo('b.large')] } : { InstanceTypes: [typeInfo('a.large')], NextToken: '2' },
    });

    const send = fakePrices((isStorage, { NextToken: token }) => {
      if (isStorage) return { PriceList: [awsPriceItem({}, 'GB-Mo', '0.10')] };

      return token
        ? { PriceList: [awsPriceItem({ instanceType: 'b.large' }, 'Hrs', '0.2')] }
        : { PriceList: [awsPriceItem({ instanceType: 'a.large' }, 'Hrs', '0.1')], NextToken: '2' };
    });
    const destroy = jest.spyOn(PricingClient.prototype, 'destroy');
    const types = await catalog.listServerTypes({ region: 'eu-west-1' });

    expect(types.map(({ id, priceMonthly }) => [id, priceMonthly !== undefined])).toEqual([
      ['a.large', true],
      ['b.large', true],
    ]);
    await catalog.listServerTypes({ region: 'eu-west-1' });
    expect(send).toHaveBeenCalledTimes(3);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('asks only for the named types when they are known', async () => {
    const calls = fakeAws({ describeInstanceTypes: () => ({ InstanceTypes: [], NextToken: 'ignored' }) });

    await expect(catalog.describeTypes('eu-west-1', ['t3.micro'])).resolves.toEqual([]);
    expect(calls.map(({ input }) => input)).toEqual([{ Filters: [{ Name: 'instance-type', Values: ['t3.micro'] }] }]);
  });

  it('offers every image for both architectures', async () => {
    const images = await catalog.listOsImages();

    expect(images).toContainEqual({
      distribution: 'ubuntu',
      version: '24.04',
      ref: 'ubuntu-24.04',
      label: 'Ubuntu 24.04 LTS',
      architectures: ['x86', 'arm'],
    });
  });

  it('checks whether a region offers the type', async () => {
    let offerings: object[] = [{ InstanceType: 't3.micro' }];
    const calls = fakeAws({ describeInstanceTypeOfferings: () => ({ InstanceTypeOfferings: offerings }) });

    await expect(catalog.checkAvailability('eu-west-1', 't3.micro')).resolves.toEqual({ isAvailable: true });
    offerings = [];
    await expect(catalog.checkAvailability('eu-west-1', 't3.micro')).resolves.toMatchObject({ isAvailable: false });
    await expect(catalog.checkAvailability('eu-west-1', '../x')).rejects.toThrow('Invalid server type');
    expect(calls).toHaveLength(2);
  });

  describe('findImage', () => {
    it('takes the newest usable image of the publisher for the architecture', async () => {
      const calls = fakeAws({
        describeImages: () => ({
          Images: [
            { ImageId: 'ami-old', RootDeviceName: '/dev/sda1', CreationDate: '2026-01-01' },
            { ImageId: 'ami-new', RootDeviceName: '/dev/sda1', CreationDate: '2026-06-01' },
            { ImageId: 'ami-broken', CreationDate: '2026-12-01' },
          ],
        }),
      });

      await expect(catalog.findImage('eu-west-1', 'debian-13', 'arm')).resolves.toMatchObject({ ImageId: 'ami-new' });
      expect(calls[0].input.Filters).toEqual(
        expect.arrayContaining([
          { Name: 'name', Values: ['debian-13-arm64-*'] },
          { Name: 'architecture', Values: ['arm64'] },
        ]),
      );
    });

    it('refuses unknown images and images the region does not have', async () => {
      const calls = fakeAws({});

      await expect(catalog.findImage('eu-west-1', 'windows-11', 'x86')).rejects.toThrow('no such image');
      expect(calls).toHaveLength(0);
      await expect(catalog.findImage('eu-west-1', 'debian-13', 'x86')).rejects.toThrow(
        'AWS offers no Debian 13 image in eu-west-1',
      );
    });
  });
});
