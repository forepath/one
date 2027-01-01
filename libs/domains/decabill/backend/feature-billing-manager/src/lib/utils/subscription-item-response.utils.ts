import { toApiServiceTypeId } from '../constants/service-type-id.constants';
import type { ServerInfoResponseDto } from '../dto/server-info-response.dto';
import type { SubscriptionItemResponseDto } from '../dto/subscription-item-response.dto';
import type { ProvisioningStatus } from '../entities/subscription-item.entity';
import type { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';

import { resolveItemProvider } from './provider-selection.utils';
import type { ServerInfo } from './provisioning.utils';
import { normalizeProvisioningService } from './scripts/script-dispatch.utils';
import { providerKindOf } from './service-kind.utils';
import { serviceDefaultName } from './service-name.utils';

export function mapSubscriptionItemToResponse(
  item: {
    id: string;
    subscriptionId: string;
    serviceTypeId: string | null;
    serviceType?: { name?: string; provider?: string | null; allowedProviders?: string[] | null } | null;
    provisioningStatus: ProvisioningStatus;
    hostname?: string;
    displayName?: string | null;
    configSnapshot?: Record<string, unknown>;
    sshAccessGrantedAt?: Date | null;
    providerReference?: string | null;
    suspendedAt?: Date | null;
    suspensionSource?: string | null;
    customerCloudAccountId?: string | null;
    leftInCustomerCloudAt?: Date | null;
  },
  stacks?: Pick<IntegratedStackRegistryService, 'resolve'>,
  planName?: string | null,
): SubscriptionItemResponseDto {
  const hasServiceType = item.serviceTypeId != null;
  const serviceKind = providerKindOf(resolveItemProvider(item));
  // Only servers run a stack; without a value it would read as the default stack.
  const service =
    hasServiceType && serviceKind === 'server'
      ? normalizeProvisioningService(item.configSnapshot?.service as string | undefined)
      : undefined;
  // Label and features come from the stack itself (registry); custom, none and unloaded stacks have none.
  const stack = service ? stacks?.resolve(service) : undefined;
  const defaultName = serviceDefaultName(item, planName);

  return {
    id: item.id,
    subscriptionId: item.subscriptionId,
    serviceTypeId: toApiServiceTypeId(item.serviceTypeId),
    serviceTypeName: item.serviceType?.name?.trim() || '',
    serviceKind,
    provisioningStatus: item.provisioningStatus,
    hostname: item.hostname,
    displayName: item.displayName ?? null,
    ...(defaultName ? { defaultName } : {}),
    ...(service ? { service } : {}),
    ...(stack
      ? {
          serviceLabel: stack.displayName,
          serviceCapabilities: { consoleLink: stack.capabilities?.consoleLink === true },
        }
      : {}),
    sshAccessGranted: item.sshAccessGrantedAt != null,
    hasProviderReference: !!item.providerReference?.trim(),
    suspended: item.suspendedAt != null,
    suspendedAt: item.suspendedAt ? new Date(item.suspendedAt).toISOString() : null,
    // Customers see the cause only; the admin's reason text stays internal.
    suspensionCause: item.suspendedAt ? (item.suspensionSource === 'dunning' ? 'payment' : 'administrative') : null,
    customerCloudAccountId: item.customerCloudAccountId ?? null,
    leftInCustomerCloudAt: item.leftInCustomerCloudAt ? new Date(item.leftInCustomerCloudAt).toISOString() : null,
  };
}

export function toServerInfoResponse(info: {
  name: string;
  publicIp: string;
  privateIp?: string;
  status: string;
  metadata?: Record<string, unknown>;
  hostname?: string;
  hostnameFqdn?: string;
}): ServerInfoResponseDto {
  return {
    name: info.name,
    publicIp: info.publicIp,
    privateIp: info.privateIp,
    status: info.status,
    metadata: info.metadata,
    hostname: info.hostname,
    hostnameFqdn: info.hostnameFqdn,
  };
}

export function mapServerInfoSnapshotToResponse(
  snapshot: Record<string, unknown>,
  hostname?: string,
  hostnameFqdn?: string,
): ServerInfoResponseDto | undefined {
  const name = typeof snapshot.name === 'string' ? snapshot.name : undefined;
  const publicIp = typeof snapshot.publicIp === 'string' ? snapshot.publicIp : undefined;

  if (!name || publicIp === undefined) {
    return undefined;
  }

  return {
    name,
    publicIp,
    privateIp: typeof snapshot.privateIp === 'string' ? snapshot.privateIp : undefined,
    status: typeof snapshot.status === 'string' ? snapshot.status : 'unknown',
    metadata:
      snapshot.metadata && typeof snapshot.metadata === 'object'
        ? (snapshot.metadata as Record<string, unknown>)
        : undefined,
    hostname,
    hostnameFqdn,
  };
}

export function mapServerInfoToResponse(info: ServerInfo): ServerInfoResponseDto {
  return toServerInfoResponse(info);
}

function trimConfigGeography(configSnapshot?: Record<string, unknown> | null): string | undefined {
  const location = configSnapshot?.['location'];
  const region = configSnapshot?.['region'];

  if (typeof location === 'string' && location.trim()) {
    return location.trim();
  }

  if (typeof region === 'string' && region.trim()) {
    return region.trim();
  }

  return undefined;
}

export function serverInfoHasGeography(metadata?: Record<string, unknown>): boolean {
  if (!metadata) {
    return false;
  }

  return ['locationName', 'regionName', 'location', 'region'].some((key) => {
    const value = metadata[key];

    return typeof value === 'string' && value.trim() !== '';
  });
}

/**
 * Fills missing provider / geography fields on server-info metadata from the item config snapshot.
 * Cached snapshots and WS payloads sometimes omit location even when the order stored one.
 */
export function enrichServerInfoWithConfigGeography(
  serverInfo: ServerInfoResponseDto | undefined,
  configSnapshot?: Record<string, unknown> | null,
  provider?: string | null,
): ServerInfoResponseDto | undefined {
  if (!serverInfo) {
    return undefined;
  }

  const metadata: Record<string, unknown> = { ...(serverInfo.metadata ?? {}) };
  let changed = false;

  if (provider?.trim() && (typeof metadata['provider'] !== 'string' || !String(metadata['provider']).trim())) {
    metadata['provider'] = provider.trim();
    changed = true;
  }

  const geography = trimConfigGeography(configSnapshot);

  if (geography) {
    if (typeof metadata['location'] !== 'string' || !String(metadata['location']).trim()) {
      metadata['location'] = geography;
      changed = true;
    }

    if (typeof metadata['region'] !== 'string' || !String(metadata['region']).trim()) {
      metadata['region'] = geography;
      changed = true;
    }
  }

  if (!changed) {
    return serverInfo;
  }

  return {
    ...serverInfo,
    metadata,
  };
}
