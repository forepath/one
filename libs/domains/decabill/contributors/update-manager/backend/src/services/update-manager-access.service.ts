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

import { UPDATE_MANAGER_MODULE_KEY } from '../constants/update-manager.constants';
import type {
  UpdateManagerAccess,
  UpdateManagerAccessOptions,
  UpdateManagerActionTarget,
} from '../types/update-manager-access.types';
import { hasActiveUpdateManager } from '../utils/update-manager-addon.utils';

/** Who may use the updates of a service, and the record of what they did. */
@Injectable()
export class UpdateManagerAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
  ) {}

  /** Owner (or admin), live subscription, active Update Manager add-on, provisioned item; suspended: admins only. */
  async assertAccess(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerAccess> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(UPDATE_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Updates module is not registered');
    }

    if (!hasActiveUpdateManager(await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId))) {
      throw new NotFoundException('The Updates add-on is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, item };
  }

  /** Audit entry `update_manager.<resourceType>.<action>` plus the `addon.action_performed` webhook (ids only). */
  async recordAction(
    { subscription, item }: UpdateManagerAccess,
    options: UpdateManagerAccessOptions,
    target: UpdateManagerActionTarget,
  ): Promise<void> {
    const event = {
      subscriptionId: subscription.id,
      itemId: item.id,
      addonKey: UPDATE_MANAGER_MODULE_KEY,
      moduleKey: UPDATE_MANAGER_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `update_manager.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Updates: ${target.action} ${target.resourceType}${target.manager ? ` (${target.manager})` : ''}`,
      userId: subscription.userId,
      correlationId: `update-manager:${item.id}`,
      context: {
        ...event,
        manager: target.manager ?? null,
        packageCount: target.packageCount ?? 0,
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      },
    });
    this.events.publish('addon.action_performed', event, subscription.userId);
  }
}
