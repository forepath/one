import {
  ADDON_MODULES,
  type AddonModulesApi,
  AUDIT_LOG,
  type AuditLogApi,
  EVENTS,
  type EventsApi,
  isLiveAccessibleSubscriptionStatus,
  ProvisioningStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import type { NetworkAccessOptions, NetworkTarget } from '../types/network-manager.types';
import { resolveNetworkManagerConfig } from '../utils/network-manager-config.utils';

import { NetworkManagerHostService } from './network-manager-host.service';

/** Which service a request may use, and the record of what was done. */
@Injectable()
export class NetworkManagerAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    private readonly host: NetworkManagerHostService,
  ) {}

  /** Access-checked target for reading, or for changes (customer access setting); `internal`: background work. */
  async getTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    access: 'read' | 'write' | 'internal',
  ): Promise<NetworkTarget> {
    return access === 'write'
      ? await this.resolveWriteTarget(subscriptionId, itemId, options)
      : await this.resolveTarget(subscriptionId, itemId, options, access === 'internal');
  }

  /**
   * Access-checked target, reachable through its node agent or over SSH (CM access pattern). `internal` (module API):
   * no ownership and suspension checks; the service must still be live, the item active and Network Manager active.
   */
  async resolveTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    internal = false,
  ): Promise<NetworkTarget> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!internal && !options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(NETWORK_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Network module is not registered');
    }

    const activeAddons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
    const moduleRow = activeAddons.find(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === NETWORK_MANAGER_MODULE_KEY,
    );

    if (!moduleRow) {
      throw new NotFoundException('The Network add-on is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin && !internal) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    await this.host.assertReachable(item);

    return { item, ownerUserId: subscription.userId, moduleRow };
  }

  async resolveWriteTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkTarget> {
    const target = await this.resolveTarget(subscriptionId, itemId, options);

    if (
      !options.asAdmin &&
      resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues).customerAccess === 'read'
    ) {
      throw new ForbiddenException('Network changes are not available for this service');
    }

    return target;
  }

  publishToOwner(
    target: NetworkTarget,
    event: 'firewall_rule.created' | 'firewall_rule.deleted' | 'network_change.applied' | 'network_change.rolled_back',
    data: Record<string, unknown>,
  ): void {
    this.events.publish(
      event,
      { subscriptionId: target.item.subscriptionId, itemId: target.item.id, ...data },
      target.ownerUserId,
    );
  }

  /** Audit entry `network_manager.<type>.<action>` plus the `addon.action_performed` webhook (ids only). */
  async recordAction(
    target: NetworkTarget,
    options: NetworkAccessOptions,
    action: { action: string; resourceType: string; resourceId: string; changeId?: string; status?: string },
  ): Promise<void> {
    const event = {
      subscriptionId: target.item.subscriptionId,
      itemId: target.item.id,
      addonKey: NETWORK_MANAGER_MODULE_KEY,
      moduleKey: NETWORK_MANAGER_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
      ...(action.changeId ? { changeId: action.changeId, status: action.status } : {}),
    };

    await this.auditLog.log({
      process: `network_manager.${action.resourceType}.${action.action}`,
      level: action.status === 'failed' ? 'warn' : 'info',
      message: `Network: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: target.ownerUserId,
      correlationId: `network-manager:${target.item.id}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.events.publish('addon.action_performed', event, target.ownerUserId);
  }
}
