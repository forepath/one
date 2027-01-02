import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import {
  ADDON_MODULES,
  type AddonModulesApi,
  AUDIT_LOG,
  type AuditLogApi,
  EVENTS,
  type EventsApi,
  isLiveAccessibleSubscriptionStatus,
  ProvisioningStatus,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ContainerHostService } from './container-host.service';

/** Which services a request may use, and the record of what was done. */
@Injectable()
export class ContainerAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    @Inject(EVENTS) private readonly publisher: EventsApi,
    private readonly host: ContainerHostService,
  ) {}

  /**
   * Access-checked target of a service (owner for audit / webhooks), reachable through its node agent or over SSH.
   * Used by every Container Manager action.
   */
  async resolveHostTarget(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<{ item: ServiceRecord; ownerUserId: string }> {
    const { item, ownerUserId } = await this.assertContainerManagerAccessWithOwner(subscriptionId, itemId, options);

    await this.host.assertReachable(item);

    return { item, ownerUserId };
  }

  /**
   * Host target for another add-on's module API: the same checks as an admin request (live subscription, active
   * Container Manager, active item), no owner check (the calling add-on authorizes its own users).
   */
  async resolveModuleTarget(
    subscriptionId: string,
    itemId: string,
  ): Promise<{ subscriptionId: string; itemId: string; item: ServiceRecord; ownerUserId: string }> {
    const { item, ownerUserId } = await this.resolveHostTarget(subscriptionId, itemId, { asAdmin: true });

    return { subscriptionId, itemId, item, ownerUserId };
  }

  /** Audit entry `container_manager.<type>.<action>` plus the `addon.action_performed` webhook (ids only). */
  async recordAction(
    subscriptionId: string,
    itemId: string,
    ownerUserId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
    target: { action: string; resourceType: string; resourceId: string },
  ): Promise<void> {
    const event = {
      subscriptionId,
      itemId,
      addonKey: CONTAINER_MANAGER_MODULE_KEY,
      moduleKey: CONTAINER_MANAGER_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `container_manager.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Containers: ${target.action} ${target.resourceType} ${target.resourceId}`,
      userId: ownerUserId,
      correlationId: `container-manager:${itemId}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.publisher.publish('addon.action_performed', event, ownerUserId);
  }

  async assertContainerManagerAccessWithOwner(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<{ item: ServiceRecord; ownerUserId: string }> {
    const item = await this.assertContainerManagerAccess(subscriptionId, itemId, options);
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    return { item, ownerUserId: subscription.userId };
  }

  async assertContainerManagerAccess(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<ServiceRecord> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!options?.asAdmin) {
      if (!options?.userId || subscription.userId !== options.userId) {
        throw new NotFoundException(`Subscription item ${itemId} not found`);
      }
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(CONTAINER_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Containers module is not registered');
    }

    const activeAddons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
    const hasModule = activeAddons.some(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === CONTAINER_MANAGER_MODULE_KEY,
    );

    if (!hasModule) {
      throw new NotFoundException('The Containers add-on is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Suspended services are powered off and closed to customers; admins keep access.
    if (item.suspendedAt && !options?.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return item;
  }
}
