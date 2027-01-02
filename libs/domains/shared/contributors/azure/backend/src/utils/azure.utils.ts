import {
  type CloudArchitecture,
  CloudProviderError,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';

import { IMAGES } from '../constants/azure-images.constants';
import { DISK_TIERS, NSG_ID, SERVER_ID } from '../constants/azure.constants';
import type {
  AzureImageReference,
  AzureOperation,
  AzurePrice,
  AzureRegionPrices,
  AzureRole,
  AzureServerPaths,
  AzureSku,
  AzureVm,
} from '../types/azure.types';

/** Only follows operations on the management API itself: the access token is never sent anywhere else. */
export function operationPath(header: unknown): AzureOperation | null {
  if (typeof header !== 'string' || !header) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(header);
  } catch {
    return null;
  }

  if (url.origin !== 'https://management.azure.com') {
    throw new CloudProviderError('failed', 'Azure returned an unexpected operation address');
  }

  return { path: url.pathname, params: Object.fromEntries(url.searchParams) };
}

export function capability(sku: AzureSku, name: string): string | undefined {
  return sku.capabilities?.find((entry) => entry.name === name)?.value;
}

export function architectureOf(sku: AzureSku): CloudArchitecture | undefined {
  const value = capability(sku, 'CpuArchitectureType');

  return value === 'Arm64' ? 'arm' : value === 'x64' ? 'x86' : undefined;
}

/** Restrictions of type `Location` block the size everywhere in the region; zone restrictions do not matter here. */
export function isOrderable(sku: AzureSku): boolean {
  return !(sku.restrictions ?? []).some((restriction) => restriction.type === 'Location');
}

export function powerStateOf(vm: AzureVm): string {
  const code = vm.properties?.instanceView?.statuses?.find((status) => status.code?.startsWith('PowerState/'))?.code;

  return code?.slice('PowerState/'.length).toLowerCase() ?? '';
}

export function diskTier(sizeGb: number): string {
  return (DISK_TIERS.find(([limit]) => sizeGb <= limit) ?? DISK_TIERS[DISK_TIERS.length - 1])[1];
}

export function allows(role: AzureRole, action: string): boolean {
  const matches = (pattern: string): boolean =>
    new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i').test(action);

  return (role.actions ?? []).some(matches) && !(role.notActions ?? []).some(matches);
}

export function imageReference(imageId: string, sku: AzureSku): AzureImageReference {
  const image = IMAGES.find((entry) => `${entry.distribution}-${entry.version}` === imageId);

  if (!image) {
    throw new CloudProviderError('invalid_input', 'Azure offers no such image');
  }

  const generations = capability(sku, 'HyperVGenerations') ?? 'V1';
  const variant = architectureOf(sku) === 'arm' ? 'arm' : generations.includes('V2') ? 'gen2' : 'gen1';

  return { publisher: image.publisher, offer: image.offer, sku: image.skus[variant], version: 'latest' };
}

export function requireSecurityGroup(value: string, subscriptionId: string): string {
  requirePattern(value, NSG_ID, 'network security group');

  if (NSG_ID.exec(value)?.[1]?.toLowerCase() !== subscriptionId.toLowerCase()) {
    throw new CloudProviderError('invalid_input', 'The network security group belongs to another subscription');
  }

  return value;
}

export function parseServerId(serverId: string, subscriptionPath: string): AzureServerPaths {
  const [, groupName, vmName] = SERVER_ID.exec(serverId) ?? [];

  if (!groupName || !vmName) {
    throw new CloudProviderError('invalid_input', 'Invalid server id');
  }

  const groupPath = `${subscriptionPath}/resourcegroups/${groupName}`;

  return { groupPath, vmPath: `${groupPath}/providers/Microsoft.Compute/virtualMachines/${vmName}`, vmName };
}

/** Prices of a region from its entries in the price list. */
export function toRegionPrices(
  machines: AzurePrice[],
  disks: AzurePrice[],
  addresses: AzurePrice[],
): AzureRegionPrices {
  const result: AzureRegionPrices = { sizes: {}, disks: {}, address: null };

  for (const price of machines) {
    const variant = `${price.skuName} ${price.meterName}`;

    if (
      price.armSkuName &&
      price.unitOfMeasure === '1 Hour' &&
      !/Windows|Cloud ?Services/i.test(price.productName ?? '') &&
      !/Spot|Low Priority/i.test(variant)
    ) {
      result.sizes[price.armSkuName] = price.retailPrice ?? 0;
    }
  }

  for (const price of disks) {
    const [, tier] = /^(E\d+) LRS Disk$/.exec(price.meterName ?? '') ?? [];

    if (tier) {
      result.disks[tier] = price.retailPrice ?? 0;
    }
  }

  result.address = addresses.find((price) => price.meterName === 'Standard IPv4 Static Public IP')?.retailPrice ?? null;

  return result;
}
