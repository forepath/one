import { Injectable } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { INTERCONNECT_ADDON_KEY, INTERCONNECT_MODULE_KEY } from '../constants/interconnect.constants';

import type { InterconnectAccessOptions } from './interconnect-access.service';

export interface InterconnectAuditAction {
  /** `network`, `member`, `link`, `subnet`, `policy`, `routing`, `bgp_peer`, `peering`, `service`. */
  resourceType: string;
  action: string;
  resourceId: string;
  networkId?: string | null;
  subscriptionId?: string | null;
  itemId?: string | null;
  status?: 'failed';
  /** Non-secret extra context (ids, counts, prefixes). */
  context?: Record<string, unknown>;
}

/**
 * Audit trail `interconnect.<resource>.<action>` plus the `addon.action_performed` webhook (ids only), like the Network
 * Manager's actions. Never pass keys, tokens or passwords in `context`.
 */
@Injectable()
export class InterconnectAuditService {
  constructor(
    private readonly auditLog: BillingAuditLogService,
    private readonly publisher: BillingNotificationPublisher,
  ) {}

  async record(
    ownerUserId: string,
    options: InterconnectAccessOptions,
    action: InterconnectAuditAction,
  ): Promise<void> {
    const event = {
      ...(action.subscriptionId ? { subscriptionId: action.subscriptionId } : {}),
      ...(action.itemId ? { itemId: action.itemId } : {}),
      ...(action.networkId ? { networkId: action.networkId } : {}),
      addonKey: INTERCONNECT_ADDON_KEY,
      moduleKey: INTERCONNECT_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
      ...(action.status ? { status: action.status } : {}),
    };

    await this.auditLog.log({
      process: `interconnect.${action.resourceType}.${action.action}`,
      level: action.status === 'failed' ? 'warn' : 'info',
      message: `Interconnect: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: ownerUserId,
      correlationId: `interconnect:${action.networkId ?? action.itemId ?? action.resourceId}`,
      context: {
        ...event,
        ...(action.context ?? {}),
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      },
    });
    this.publisher.publish('addon.action_performed', event, ownerUserId);
  }
}
