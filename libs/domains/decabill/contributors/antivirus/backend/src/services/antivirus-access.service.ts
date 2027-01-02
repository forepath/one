import {
  ADDON_MODULES,
  AUDIT_LOG,
  EVENTS,
  ProvisioningStatus,
  SERVICES,
  SUBSCRIPTIONS,
  SUBSCRIPTION_ADDONS,
  SUSPENDED_SERVICE_MESSAGE,
  isLiveAccessibleSubscriptionStatus,
  type AddonModulesApi,
  type AuditLogApi,
  type EventsApi,
  type ServicesApi,
  type SubscriptionAddonsApi,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ANTIVIRUS_MODULE_KEY } from '../constants/antivirus.constants';
import { type AntivirusAccess } from '../types/antivirus-access.types';
import { type AntivirusAccessOptions } from '../types/antivirus-access.types';

/** Who may use the antivirus of a service, and the record of what they did. */
@Injectable()
export class AntivirusAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
  ) {}

  /**
   * Same checks as the Container Manager: owner (others get 404), live subscription, an active Antivirus module row,
   * an active provisioned item; suspended services are closed to customers (admins keep access).
   */
  async assertAccess(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusAccess> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    if (!options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModules.has(ANTIVIRUS_MODULE_KEY)) {
      throw new BadRequestException('Antivirus module is not registered');
    }

    const activeAddons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
    const addonRow = activeAddons.find(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === ANTIVIRUS_MODULE_KEY,
    );

    if (!addonRow) {
      throw new NotFoundException('Antivirus is not enabled for this service');
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, item, addonRow };
  }

  /** Audit entry `antivirus.<resourceType>.<action>` plus the `addon.action_performed` webhook (ids only). */
  async recordAction(
    ctx: AntivirusAccess,
    options: AntivirusAccessOptions,
    target: { action: string; resourceType: string; resourceId: string },
  ): Promise<void> {
    const event = {
      subscriptionId: ctx.subscription.id,
      itemId: ctx.item.id,
      addonKey: ctx.addonRow.addon?.key ?? ANTIVIRUS_MODULE_KEY,
      moduleKey: ANTIVIRUS_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `antivirus.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Antivirus: ${target.action} ${target.resourceType} ${target.resourceId}`,
      userId: ctx.subscription.userId,
      correlationId: `antivirus:${ctx.item.id}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.events.publish('addon.action_performed', event, ctx.subscription.userId);
  }
}
