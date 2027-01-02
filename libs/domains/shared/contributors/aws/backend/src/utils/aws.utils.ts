import { type InstanceTypeInfo, type ResourceType, type TagSpecification } from '@aws-sdk/client-ec2';
import { type CloudArchitecture, CloudProviderError } from '@forepath/shared/backend/util-cloud-providers';

import { SERVER_TAG } from '../constants/aws.constants';
import { type AwsPriceListItem } from '../types/aws.types';

/** Region, instance and the tag of everything that belongs to it. */
const SERVER_ID = /^((?:af|ap|ca|eu|il|me|mx|sa|us)-[a-z]{2,12}-\d):(i-[0-9a-f]{8,17}):([0-9a-f]{10})$/;

export function architectureOf(type: InstanceTypeInfo): CloudArchitecture | undefined {
  const supported: string[] = type.ProcessorInfo?.SupportedArchitectures ?? [];

  if (supported.includes('x86_64')) {
    return 'x86';
  }

  return supported.includes('arm64') ? 'arm' : undefined;
}

export function distinct(...lists: Array<Array<string | undefined> | undefined>): string[] {
  return [...new Set(lists.flatMap((list) => list ?? []).filter((id): id is string => Boolean(id)))];
}

export function parseServerId(serverId: string): { region: string; instanceId: string; token: string } {
  const [, region, instanceId, token] = SERVER_ID.exec(serverId) ?? [];

  if (!region || !instanceId || !token) {
    throw new CloudProviderError('invalid_input', 'Invalid server id');
  }

  return { region, instanceId, token };
}

export function tags(
  type: ResourceType,
  name: string,
  token: string,
  extra: Record<string, string> = {},
): TagSpecification[] {
  const values: Record<string, string> = { Name: name, [SERVER_TAG]: token, ...extra };

  return [{ ResourceType: type, Tags: Object.entries(values).map(([Key, Value]) => ({ Key, Value })) }];
}

/** Price in USD for the unit; a product can have several with other units. */
export function onDemandPrice(item: AwsPriceListItem, unit: string): number | null {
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
