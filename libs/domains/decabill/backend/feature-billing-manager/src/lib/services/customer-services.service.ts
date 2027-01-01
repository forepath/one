import { Injectable, Logger } from '@nestjs/common';

import type { CustomerServiceListDto, CustomerServiceListItemDto } from '../dto/customer-service.dto';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { providerKindOf } from '../utils/service-kind.utils';
import { serviceDefaultName } from '../utils/service-name.utils';

import { SubscriptionItemServerService } from './subscription-item-server.service';

export const DEFAULT_SERVICE_LIST_LIMIT = 5;
export const MAX_SERVICE_LIST_LIMIT = 50;
/** States older than this are refreshed in the background when a list shows them. */
export const SERVICE_STATE_MAX_AGE_MS = 5 * 60_000;
const REFRESH_MEMORY_MAX_ENTRIES = 5_000;

export interface CustomerServiceListParams {
  limit?: number;
  offset?: number;
  /** Returns the page that contains this service instead of `offset` (ignored when it is not in the list). */
  aroundItemId?: string;
}

/**
 * The customer's own services as a light list (sidebar): names and last known states from the database. The provider is
 * never asked while the request waits; states that are too old are refreshed in the background, only for the services
 * of the returned page.
 */
@Injectable()
export class CustomerServicesService {
  private readonly logger = new Logger(CustomerServicesService.name);
  /** Last refresh per item (per process), so open consoles do not multiply provider calls. */
  private readonly refreshedAt = new Map<string, number>();

  constructor(
    private readonly items: SubscriptionItemsRepository,
    private readonly servers: SubscriptionItemServerService,
  ) {}

  async list(userId: string, params: CustomerServiceListParams = {}): Promise<CustomerServiceListDto> {
    const limit = clamp(params.limit ?? DEFAULT_SERVICE_LIST_LIMIT, 1, MAX_SERVICE_LIST_LIMIT);
    const ids = await this.items.findServiceIdsOfUser(userId);
    const around = params.aroundItemId ? ids.indexOf(params.aroundItemId) : -1;
    const wanted = around >= 0 ? around - (around % limit) : Math.max(0, Math.trunc(params.offset ?? 0));
    // A page past the end (a service ended meanwhile) falls back to the last one.
    const lastPage = ids.length > 0 ? Math.floor((ids.length - 1) / limit) * limit : 0;
    const offset = Math.min(wanted, lastPage);
    const pageIds = ids.slice(offset, offset + limit);
    const byId = new Map((await this.items.findServicesByIds(userId, pageIds)).map((item) => [item.id, item]));
    const rows = pageIds.flatMap((id) => byId.get(id) ?? []);

    this.refreshStates(rows);

    return { items: rows.map(toListItem), total: ids.length, limit, offset };
  }

  private refreshStates(rows: readonly SubscriptionItemEntity[]): void {
    const now = Date.now();

    for (const item of rows) {
      if (!hasServer(item) || now - (this.refreshedAt.get(item.id) ?? 0) < SERVICE_STATE_MAX_AGE_MS) continue;

      if (this.refreshedAt.size >= REFRESH_MEMORY_MAX_ENTRIES) this.refreshedAt.clear();

      this.refreshedAt.set(item.id, now);
      void this.servers.refreshServerInfoSnapshot(item).catch((error: unknown) => {
        this.logger.debug(`State of item ${item.id} not refreshed: ${(error as Error)?.message ?? error}`);
      });
    }
  }
}

function hasServer(item: SubscriptionItemEntity): boolean {
  return (
    item.provisioningStatus === ProvisioningStatus.ACTIVE &&
    !!item.providerReference &&
    providerKindOf(resolveItemProvider(item)) === 'server'
  );
}

function toListItem(item: SubscriptionItemEntity): CustomerServiceListItemDto {
  const defaultName = serviceDefaultName(item, item.subscription?.plan?.name) ?? item.subscription?.number ?? '';
  const alias = item.displayName?.trim() || null;
  const provider = resolveItemProvider(item) ?? undefined;
  const status = item.serverInfoSnapshot?.['status'];

  return {
    itemId: item.id,
    subscriptionId: item.subscriptionId,
    // Domain services store their domain as the name: that is no alias.
    displayName: alias === defaultName ? null : alias,
    defaultName,
    serviceKind: providerKindOf(provider),
    provisioningStatus: item.provisioningStatus,
    hasDetailPage: item.provisioningStatus === ProvisioningStatus.ACTIVE && !!item.providerReference,
    suspended: item.suspendedAt != null,
    serverInfo:
      hasServer(item) && typeof status === 'string' ? { status, metadata: provider ? { provider } : {} } : null,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : min;
}
