import {
  DescribeImagesCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeInstanceTypesCommand,
  DescribeRegionsCommand,
  type Image,
  type InstanceTypeInfo,
} from '@aws-sdk/client-ec2';
import { GetProductsCommand, PricingClient } from '@aws-sdk/client-pricing';
import {
  cachedPublicPrices,
  type CloudArchitecture,
  type CloudAvailability,
  type CloudLocation,
  type CloudOsImage,
  CloudProviderError,
  type CloudServerType,
  type CloudServerTypeQuery,
  HOURS_PER_MONTH,
  normalizeDiskSizeGb,
  requirePattern,
  roundPrice,
} from '@forepath/shared/backend/util-cloud-providers';

import { IMAGES } from '../constants/aws-images.constants';
import { DEFAULT_REGION, INSTANCE_TYPE, REGION_ID } from '../constants/aws.constants';
import { type AwsPriceListItem, type AwsRegionPrices } from '../types/aws.types';
import { architectureOf, onDemandPrice } from '../utils/aws.utils';

import { AwsApiClient } from './aws-api.client';

/** The Price List API only runs in a few regions; prices of every region are available there. */
const PRICING_REGION = 'us-east-1';
/** Public IPv4 address, same price in every region. */
const PUBLIC_IPV4_USD_PER_HOUR = 0.005;
const INSTANCE_PRICE_FILTERS: Readonly<Record<string, string>> = {
  operatingSystem: 'Linux',
  tenancy: 'Shared',
  preInstalledSw: 'NA',
  capacitystatus: 'Used',
  licenseModel: 'No License required',
  marketoption: 'OnDemand',
  productFamily: 'Compute Instance',
};

/** What an account can order: regions, server types with prices, and images. */
export class AwsCatalogClient {
  constructor(private readonly api: AwsApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    const { Regions = [] } = await this.api.call(() =>
      this.api.ec2(DEFAULT_REGION).send(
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

    const { InstanceTypeOfferings = [] } = await this.api.call(() =>
      this.api.ec2(region).send(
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

  async describeTypes(region: string, only?: string[]): Promise<InstanceTypeInfo[]> {
    const types: InstanceTypeInfo[] = [];
    let nextToken: string | undefined;

    do {
      const page = await this.api.call(() =>
        this.api.ec2(region).send(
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

  async findImage(region: string, imageId: string, architecture: CloudArchitecture): Promise<Image> {
    const known = IMAGES.find((image) => `${image.distribution}-${image.version}` === imageId);

    if (!known) {
      throw new CloudProviderError('invalid_input', 'AWS offers no such image');
    }

    const { Images = [] } = await this.api.call(() =>
      this.api.ec2(region).send(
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

  /** On-demand Linux prices of a region (public list prices, the same for every account). */
  private async regionPrices(region: string): Promise<AwsRegionPrices> {
    return await cachedPublicPrices(`aws:${region}`, async () => {
      const client = new PricingClient(
        this.api.clientConfig(PRICING_REGION, `https://api.pricing.${PRICING_REGION}.amazonaws.com`),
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

  private async products(client: PricingClient, filters: Record<string, string>): Promise<AwsPriceListItem[]> {
    const items: AwsPriceListItem[] = [];
    let nextToken: string | undefined;

    do {
      const page = await this.api.call(() =>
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

      items.push(...(page.PriceList ?? []).map((entry: unknown) => JSON.parse(String(entry)) as AwsPriceListItem));
      nextToken = page.NextToken;
    } while (nextToken);

    return items;
  }
}
