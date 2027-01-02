import {
  ADDON_MODULES,
  type AddonModulesApi,
  DNS_ZONES,
  type DnsZonesApi,
  HOSTNAME_RECORDS,
  type HostnameRecordsApi,
  ProvisioningStatus,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import {
  isLiveAccessibleSubscriptionStatus,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  APP_STORE_DNS_MODULE_KEY,
  APP_STORE_MODULE_KEY,
  APP_STORE_NETWORK_MODULE_KEY,
  APP_STORE_REQUIRED_MODULE_KEY,
} from '../constants/application-store.constants';
import type { AppStoreActor, AppStoreServiceContext } from '../types/app-store-access.types';

/**
 * Access checks of the Application Store: the subscription belongs to the caller (admins: any), is live, has the
 * active Application Store add-on, the item is active and provisioned and (for customers) not suspended. Also tells
 * which optional modules are active on the subscription.
 */
@Injectable()
export class AppStoreAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(HOSTNAME_RECORDS) private readonly hostnameRecords: HostnameRecordsApi,
  ) {}

  async assertService(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreServiceContext> {
    const asAdmin = actor.asAdmin === true;
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(APP_STORE_MODULE_KEY)) {
      throw new BadRequestException('Application Store module is not registered');
    }

    const modules = await this.activeModules(subscriptionId);

    if (!modules.has(APP_STORE_MODULE_KEY)) {
      throw new NotFoundException('The Application Store is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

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
    const rows = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);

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
    const items = await this.services.findByIdsWithSubscription(itemIds);
    const zoneIds = items.flatMap(({ displayName, dnsZoneId }) => (!displayName && dnsZoneId ? [dnsZoneId] : []));
    const zones = new Map((await this.zones.findByIds([...new Set(zoneIds)])).map((zone) => [zone.id, zone.name]));

    return new Map(
      items.map((item) => [
        item.id,
        item.displayName || this.fqdnOf(item, zones.get(item.dnsZoneId ?? '')) || item.subscription?.number || item.id,
      ]),
    );
  }

  /** `hostname.zone` of the service (null without a hostname). */
  async serviceFqdn(item: Pick<ServiceRecord, 'hostname' | 'dnsZoneId'>): Promise<string | null> {
    return item.hostname && item.dnsZoneId
      ? this.fqdnOf(item, (await this.zones.findById(item.dnsZoneId))?.name)
      : this.fqdnOf(item);
  }

  publicIpv4(item: Pick<ServiceRecord, 'serverInfoSnapshot'>): string {
    const ip = item.serverInfoSnapshot?.['publicIp'];

    return typeof ip === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip.trim()) ? ip.trim() : '';
  }

  private fqdnOf({ hostname }: Pick<ServiceRecord, 'hostname'>, zoneName?: string): string | null {
    return hostname ? `${hostname}.${zoneName ?? this.hostnameRecords.defaultBaseDomain()}`.toLowerCase() : null;
  }
}
