import {
  ADDON_MODULES,
  type AddonModulesApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  isLiveAccessibleSubscriptionStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonRecord,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { DNS_MANAGER_MODULE_KEY } from '../constants/dns-manager.constants';
import type { DnsAccessContext, DnsGrantContext, DnsManagerActor } from '../types/dns-manager.types';
import { readOnlyDomain } from '../utils/dns-errors.utils';
import { rootOfGrant } from '../utils/dns-grant-view.utils';
import { resolveDnsManagerLimits } from '../utils/dns-manager-limits.utils';

/**
 * Who may use the DNS of a service. Customers need the active add-on, a live and unsuspended service and a writable
 * grant; admins always have write access.
 */
@Injectable()
export class DnsAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
  ) {}

  /** The caller's service (admins: any) with the active add-on; customers are refused while it is suspended. */
  async assertAccess(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsAccessContext> {
    const asAdmin = actor.asAdmin === true;
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(DNS_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('DNS module is not registered');
    }

    const moduleRow = await this.findModuleRow(subscriptionId);

    if (!moduleRow) {
      throw new NotFoundException('The DNS add-on is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Suspended services are closed to customers; admins keep access.
    if (item.suspendedAt && !asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, moduleRow, limits: resolveDnsManagerLimits(moduleRow.addon?.configDefaultValues), asAdmin };
  }

  async findModuleRow(
    subscriptionId: string,
    options: { includePending?: boolean } = {},
  ): Promise<SubscriptionAddonRecord | null> {
    const rows = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);

    return (
      rows.find(
        (row) =>
          (row.status === 'active' || (options.includePending === true && row.status === 'pending')) &&
          row.addon?.implementationType === 'module' &&
          row.addon.moduleKey === DNS_MANAGER_MODULE_KEY,
      ) ?? null
    );
  }

  /** A grant of the service with everything that is needed to work with its records. */
  async resolveGrant(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    actor: DnsManagerActor,
    mode: 'read' | 'write',
  ): Promise<DnsGrantContext> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grant = await this.grants.findByIdAndSubscriptionId(grantId, subscriptionId);

    if (!grant?.zone) {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    if (mode === 'write' && !ctx.asAdmin && grant.access !== 'write') {
      throw new ForbiddenException('This zone is read-only for this service');
    }

    if (mode === 'write' && !ctx.asAdmin && (await this.isLockedByOtherService(grant))) {
      throw readOnlyDomain();
    }

    const provider = await this.hosting.providerForZone(grant.zone);

    return {
      ...ctx,
      grant,
      zone: grant.zone,
      provider,
      records: {
        zone: grant.zone,
        scope: grant.scope,
        root: rootOfGrant(grant, grant.zone),
        provider,
        recordQuota: ctx.limits.recordQuota,
        asAdmin: ctx.asAdmin,
        subscriptionId: ctx.subscription.id,
        grantId: grant.id,
      },
    };
  }

  /**
   * A domain is one zone for all its services: read-only or suspended on one of them, it cannot be changed through
   * another one either (same rule as on the Domains page).
   */
  async isLockedByOtherService(grant: DnsZoneGrantRecord): Promise<boolean> {
    if (grant.scope !== 'zone') return false;

    for (const other of await this.grants.findByZoneId(grant.zoneId)) {
      if (other.id === grant.id || other.scope !== 'zone') continue;

      if (other.access !== 'write' || (await this.services.hasSuspendedItem(other.subscriptionId))) {
        return true;
      }
    }

    return false;
  }
}
