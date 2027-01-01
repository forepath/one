import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { LEGACY_DEFAULT_BASE_DOMAIN } from '../../../dns/services/service-hostname-dns.service';
import { normalizeZoneName } from '../../../dns/utils/dns-name.utils';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type { SubscriptionEntity } from '../../../entities/subscription.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  APP_STORE_DNS_MODULE_KEY,
  APP_STORE_MODULE_KEY,
  APP_STORE_NETWORK_MODULE_KEY,
  APP_STORE_REQUIRED_MODULE_KEY,
} from '../constants/application-store.constants';

/** Who calls: the owning customer (`userId`) or an admin; `actorUserId` is recorded. */
export interface AppStoreActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface AppStoreServiceContext {
  subscription: SubscriptionEntity;
  item: SubscriptionItemEntity;
  ownerUserId: string;
  asAdmin: boolean;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean; containerManager: boolean };
}

/**
 * Access checks of the Application Store: the subscription belongs to the caller (admins: any), is live, has the
 * active Application Store add-on, the item is active and provisioned and (for customers) not suspended. Also tells
 * which optional modules are active on the subscription.
 */
@Injectable()
export class AppStoreAccessService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly zonesRepository: DnsZonesRepository,
  ) {}

  async assertService(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreServiceContext> {
    const asAdmin = actor.asAdmin === true;
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(APP_STORE_MODULE_KEY)) {
      throw new BadRequestException('Application Store module is not registered');
    }

    const modules = await this.activeModules(subscriptionId);

    if (!modules.has(APP_STORE_MODULE_KEY)) {
      throw new NotFoundException('The Application Store is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return {
      subscription,
      item,
      ownerUserId: subscription.userId,
      asAdmin,
      modules: {
        dnsManager: modules.has(APP_STORE_DNS_MODULE_KEY),
        networkManager: modules.has(APP_STORE_NETWORK_MODULE_KEY),
        interconnect: modules.has('interconnect'),
        containerManager: modules.has(APP_STORE_REQUIRED_MODULE_KEY),
      },
    };
  }

  /** Module keys of the subscription's active module add-ons. */
  async activeModules(subscriptionId: string): Promise<Set<string>> {
    const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);

    return new Set(
      rows.flatMap((row) =>
        row.status === 'active' && row.addon?.implementationType === 'module' && row.addon.moduleKey
          ? [row.addon.moduleKey]
          : [],
      ),
    );
  }

  /** Names of servers for lists: given by the customer, else the host name, else the subscription number. */
  async serverNames(itemIds: readonly string[]): Promise<Map<string, string>> {
    const items = await this.subscriptionItemsRepository.findByIdsWithSubscription(itemIds);
    const zoneIds = items.flatMap(({ displayName, dnsZoneId }) => (!displayName && dnsZoneId ? [dnsZoneId] : []));
    const zones = new Map(
      (await this.zonesRepository.findByIds([...new Set(zoneIds)])).map((zone) => [zone.id, zone.name]),
    );

    return new Map(
      items.map((item) => [
        item.id,
        item.displayName || fqdnOf(item, zones.get(item.dnsZoneId ?? '')) || item.subscription?.number || item.id,
      ]),
    );
  }

  /** `hostname.zone` of the service (null without a hostname). */
  async serviceFqdn(item: Pick<SubscriptionItemEntity, 'hostname' | 'dnsZoneId'>): Promise<string | null> {
    return item.hostname && item.dnsZoneId
      ? fqdnOf(item, (await this.zonesRepository.findById(item.dnsZoneId))?.name)
      : fqdnOf(item);
  }

  publicIpv4(item: Pick<SubscriptionItemEntity, 'serverInfoSnapshot'>): string {
    const ip = item.serverInfoSnapshot?.['publicIp'];

    return typeof ip === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip.trim()) ? ip.trim() : '';
  }
}

function fqdnOf(item: Pick<SubscriptionItemEntity, 'hostname'>, zoneName?: string): string | null {
  return item.hostname
    ? `${item.hostname}.${zoneName ?? normalizeZoneName(process.env['DNS_BASE_DOMAIN']) ?? LEGACY_DEFAULT_BASE_DOMAIN}`.toLowerCase()
    : null;
}
